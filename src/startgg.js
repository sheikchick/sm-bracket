// All start.gg requests go through startggFetch. In the main thread it sends them
// through one shared Bottleneck limiter. Worker threads each load their own copy of
// this module, so a limiter of their own would let concurrent workers exceed the
// rate limit between them. Instead they pass each request to the main thread over
// the MessagePort that createWorkerPort() makes, given to the worker as
// workerData.startggPort.
var Bottleneck = require("bottleneck/es5");
const { isMainThread, workerData, MessageChannel } = require("worker_threads");

const logging = require("./logging.js");

const STARTGG_URL = 'https://api.start.gg/gql/alpha'

const STATEARRAY = "[3]"

global.sggFetchTimestamp = 0

// Waits before each retry of a failed request. A request is tried once, then
// once more after each delay.
const RETRY_DELAYS_MS = [2000, 5000, 15000]

// An attempt that takes longer than this is aborted and retried like a network error.
const REQUEST_TIMEOUT_MS = 30 * 1000

// Bottleneck priorities: lower runs first, default 5. Use PRIORITY_HIGH for requests
// the user is waiting on in the UI, so they don't queue behind tournament imports.
exports.PRIORITY_HIGH = 0
exports.PRIORITY_DEFAULT = 5

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/* start.gg allows 80 requests in any rolling 60 seconds. Starting requests 800ms
   apart (75/min) means the 80th request lands ~3s past the 60s mark, which leaves
   room for timer and network jitter. A reservoir that refills every minute can't
   guarantee this: it allows a full minute's worth on each side of a refill, so
   start.gg can see nearly twice the cap.
   maxConcurrent is kept low because Bottleneck commits up to that many jobs ahead
   of time, and priority only reorders jobs that aren't committed yet. With 3, a
   PRIORITY_HIGH request waits at most ~2.4s, and the full rate holds as long as
   responses take under ~2.4s. */
const startggLimiter = isMainThread ? new Bottleneck({
	minTime: 800,
	maxConcurrent: 3
}) : null

const send = (body, priority) => startggLimiter.schedule({ priority }, () => fetch(STARTGG_URL, {
	method: 'POST',
	headers: {
		'Authorization': 'Bearer ' + global.config.startggApiKey,
		'Content-Type': 'application/json',
	},
	body: JSON.stringify(body),
	signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
}))

// Main thread: sends the request through the limiter. Network errors, timeouts, rate
// limiting (429) and server errors (5xx) are retried with backoff, each attempt going
// through the limiter again. After the last retry the error is thrown, or the failed
// response's body is returned.
const fetchInMainThread = async (body, priority = exports.PRIORITY_DEFAULT) => {
	for (let attempt = 0; ; attempt++) {
		let response = null
		let result = null
		let error = null
		try {
			response = await send(body, priority)
			// Read the body here too, so a timeout while downloading it is retried
			result = await response.json()
		} catch (err) {
			error = err
		}
		const retryable = error !== null || response.status === 429 || response.status >= 500
		if (!retryable || attempt >= RETRY_DELAYS_MS.length) {
			if (error) throw error
			return result
		}
		const delay = RETRY_DELAYS_MS[attempt]
		const cause = response && !response.ok ? `HTTP ${response.status}` : error.message
		logging.output(`start.gg request failed (${cause}), retrying in ${delay / 1000}s (retry ${attempt + 1}/${RETRY_DELAYS_MS.length})`)
		await sleep(delay)
	}
}

// Worker thread: hands the request to the main thread and waits for its answer.
// The port is only ref'd while requests are pending, so it doesn't keep an
// otherwise finished worker alive.
const workerPort = isMainThread ? null : workerData?.startggPort
const pending = new Map()
let nextRequestId = 0
if (workerPort) {
	workerPort.on('message', ({ id, result, error }) => {
		const request = pending.get(id)
		if (!request) return
		pending.delete(id)
		if (pending.size === 0) workerPort.unref()
		error === undefined ? request.resolve(result) : request.reject(new Error(error))
	})
	workerPort.unref()
}

const fetchViaMainThread = (body, priority) => new Promise((resolve, reject) => {
	if (!workerPort) {
		reject(new Error("start.gg requests from a worker need workerData.startggPort (see createWorkerPort)"))
		return
	}
	const id = nextRequestId++
	pending.set(id, { resolve, reject })
	workerPort.ref()
	workerPort.postMessage({ id, body, priority })
})

// Sends a GraphQL body ({ query, variables }) to start.gg. Resolves with the parsed JSON response.
// priority: PRIORITY_HIGH or PRIORITY_DEFAULT (the default).
exports.startggFetch = (body, priority) => isMainThread ? fetchInMainThread(body, priority) : fetchViaMainThread(body, priority)

// Main thread only. Returns a MessagePort for a worker that will call start.gg; pass it
// in workerData as startggPort and in the Worker's transferList. The channel closes
// when the worker exits.
exports.createWorkerPort = () => {
	const { port1, port2 } = new MessageChannel()
	port1.on('message', async ({ id, body, priority }) => {
		try {
			port1.postMessage({ id, result: await fetchInMainThread(body, priority) })
		} catch (e) {
			port1.postMessage({ id, error: String(e?.message || e) })
		}
	})
	return port2
}

/* Only 1v1 events can be imported: the import reads one player per entrant. Event.type
   1 means each entrant is a single participant (the values aren't in the schema), and
   teamRosterSize is checked too in case a team event is marked type 1. The event needs
   the type and teamRosterSize { maxPlayers } fields. */
exports.isSinglesEvent = (event) => event?.type === 1 && !(event?.teamRosterSize?.maxPlayers > 1)

exports.getTournamentEvents = (tournamentSlug) => new Promise((resolve, reject) => {
	if (global.config.startggApiKey) {
		this.startggFetch({
				query: `
				query TournamentEvents($name:String!){
					tournament(slug:$name){
						id
						name
						endAt
						images {
							type
							url
						}
						events{
							id
							name
							numEntrants
							rulesetId
							type
							teamRosterSize {
								maxPlayers
							}
							videogame {
								id
								name
							}
						}
					}
				}
			`,
				variables: {
					name: tournamentSlug
				},
			}, exports.PRIORITY_HIGH) /* the user is waiting on this lookup in the UI */
			.then((result) => {
				resolve(result.data.tournament)
			})
			.catch((e) => {
				logging.outputError(e)
				reject(1)
			})
	} else {
		reject(0) 
	}
});

exports.getEventData = (eventId) => new Promise((resolve, reject) => {
	this.startggFetch({
			query: `
				query EventMatches($eventId: ID!){
					event(id: $eventId){
						name
						type
						teamRosterSize {
							maxPlayers
						}
						entrants{
							pageInfo {
								total
							}
						}
						sets {
							pageInfo {
								total
								totalPages
							}
						}
						numEntrants
						tournament {
							name
							slug
							endAt
						}
						updatedAt
					}
				}
			`,
			variables: {
				eventId: eventId
			},
		})
		.then((result) => {
			resolve(result.data.event)
		})
		.catch(reject);
});

exports.getEventSetsPage = (eventId, page) => new Promise((resolve, reject) => {
	this.startggFetch({
			query: `
				query EventMatches($eventId: ID!, $page: Int!, $perPage: Int!){
					event(id: $eventId){
						sets(
							page: $page
							perPage: $perPage
							sortType: MAGIC
							filters: {
								hideEmpty: ${true}
								state: ${STATEARRAY}
							}
						) {
							nodes {
								id
								fullRoundText
								phaseGroup {
									bracketType
									displayIdentifier
									phase {
										name
									}
								}
								slots {
									entrant {
										id
										name
										participants {
											gamerTag
											contactInfo {
												country
											}
											user {
												discriminator
												location {
													country
												}
											}
										}
									}
								}
								displayScore
								completedAt
								winnerId
							}
						}
					}
				}
			`,
			variables: {
				eventId: eventId,
				page: page,
				perPage: global.config.startggPageSize
			},
		})
		.then((result) => {
			resolve(result)
		})
		.catch((e) => {
			logging.outputError(e)
			resolve()
		})
});

exports.getSet = (setId) => new Promise((resolve, reject) => {
	this.startggFetch({
			query: `
				query Set($setId: ID!){
					set(id: $setId){
						id
						fullRoundText
						phaseGroup {
							bracketType
							displayIdentifier
							phase {
								name
							}
						}
						slots {
							entrant {
								id
								name
								participants {
									gamerTag
									contactInfo {
										country
									}
									user {
										discriminator
										location {
											country
										}
									}
								}
							}
						}
						winnerId
					}
				}
			`,
			variables: {
				setId: setId,
			},
		})
		.then((result) => {
			resolve(result)
		})
		.catch(reject);
});

exports.getEventAttendeePage = (eventId, page) => new Promise((resolve, reject) => {
	this.startggFetch({
			query: `
				query EventMatches($eventId: ID!, $page: Int!, $perPage: Int!){
					event(id: $eventId){
						entrants(query:{page: $page, perPage: $perPage}) {
							nodes {
								id
								name
								isDisqualified
								participants{
									gamerTag
									user {
										discriminator
										location {
											country
										}
									}
								}
								standing {
									placement
								}
							}
						}
					}
				}
			`,
			variables: {
				eventId: eventId,
				page: page,
				perPage: global.config.startggPageSize
			},
		})
		.then((result) => {
			resolve(result)
		})
		.catch((e) => {
			logging.outputError(e)
			resolve()
		})
});