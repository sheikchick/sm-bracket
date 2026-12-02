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
const MIN_TIME_MS = 800
const startggLimiter = isMainThread ? new Bottleneck({
	minTime: MIN_TIME_MS,
	maxConcurrent: 3
}) : null

/* Rate limiting (HTTP 429). The 800ms spacing keeps the app under the cap, so a 429
   means something else is using the same API key, or start.gg's limit changed.
   Measured in Dec 2026: the 81st request in 60s gets a 429 with no Retry-After or
   rate-limit headers, the block lasts until the oldest request in the window is 60s
   old, and the refused requests don't seem to count. So on a 429 every request
   pauses for a full window (RATE_LIMIT_PAUSE_MS), which clears it of the app's own
   requests. A request is retried after at most RATE_LIMIT_RETRIES pauses, then
   fails, so a key that stays blocked fails imports instead of stalling them. */
const RATE_LIMIT_PAUSE_MS = 60 * 1000
const RATE_LIMIT_RETRIES = 3
let pausedUntil = 0
let lastSendAt = 0

/* Waits out a rate-limit pause, then for this request's turn: requests are sent at
   least MIN_TIME_MS apart. Bottleneck spaces when jobs start, but the jobs that
   waited through a pause would all end it at once, and without this they'd reach
   start.gg together. */
const waitForTurn = async () => {
	if (Date.now() < pausedUntil) {
		await sleep(pausedUntil - Date.now())
	}
	const slot = Math.max(lastSendAt + MIN_TIME_MS, Date.now())
	lastSendAt = slot
	if (slot > Date.now()) {
		await sleep(slot - Date.now())
	}
	// A 429 while this request waited started another pause
	if (Date.now() < pausedUntil) {
		return waitForTurn()
	}
}

// Starts a pause unless one is running. Requests already in flight when start.gg
// started refusing get a 429 too; they don't extend the pause.
const pauseForRateLimit = (message) => {
	if (Date.now() < pausedUntil) return
	pausedUntil = Date.now() + RATE_LIMIT_PAUSE_MS
	logging.output(`start.gg rate limit hit (${message || "no message"}), pausing all requests for ${RATE_LIMIT_PAUSE_MS / 1000}s`)
}

const send = (body, priority) => startggLimiter.schedule({ priority }, async () => {
	await waitForTurn()
	return fetch(STARTGG_URL, {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	})
})

// Main thread: sends the request through the limiter. A 429 pauses every request (see
// above) and is retried up to RATE_LIMIT_RETRIES times. Network errors, timeouts and
// server errors (5xx) are retried after each of RETRY_DELAYS_MS. Each attempt goes
// through the limiter again. After the last retry the error is thrown, or the failed
// response's body is returned.
const fetchInMainThread = async (body, priority = exports.PRIORITY_DEFAULT) => {
	let errorRetries = 0
	let rateLimitRetries = 0
	for (;;) {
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

		if (response?.status === 429) {
			if (rateLimitRetries >= RATE_LIMIT_RETRIES) {
				logging.outputError(`start.gg request still rate limited after ${RATE_LIMIT_RETRIES} pauses, giving up`)
				return result || { success: false, message: "Rate limit exceeded" }
			}
			rateLimitRetries++
			pauseForRateLimit(result?.message)
			continue
		}

		const retryable = error !== null || response.status >= 500
		if (!retryable || errorRetries >= RETRY_DELAYS_MS.length) {
			if (error) throw error
			return result
		}
		const delay = RETRY_DELAYS_MS[errorRetries++]
		const cause = response && !response.ok ? `HTTP ${response.status}` : error.message
		logging.output(`start.gg request failed (${cause}), retrying in ${delay / 1000}s (retry ${errorRetries}/${RETRY_DELAYS_MS.length})`)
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

/* Event import queries.
   start.gg refuses a request that could return more than 1000 objects. It counts
   perPage × the objects in one node, whether or not the page is full. Measured costs:
   a set node is 8 objects and an entrant node 6, so the largest pages that fit are
   124 sets and 166 entrants. Sets carry only entrant ids: the players' details come
   from the entrants pages, which list every entrant of the event. */
const SET_FIELDS = `
	id
	fullRoundText
	phaseGroup { phase { name } }
	slots { entrant { id } }
	displayScore
	completedAt
	winnerId`
const ENTRANT_FIELDS = `
	id
	name
	isDisqualified
	participants {
		gamerTag
		contactInfo { country }
		user { discriminator location { country } }
	}
	standing { placement }`
// Completed (state 3) sets that have entrants
const SETS_ARGS = `sortType: MAGIC, filters: { hideEmpty: true, state: [3] }`

// Page sizes when config.json doesn't set them, a little under the largest that fit
exports.DEFAULT_SETS_PAGE_SIZE = 120
exports.DEFAULT_ENTRANTS_PAGE_SIZE = 160
// The first request holds the event's details and both first pages, which have to
// share the 1000 objects: 60 × 8 + 80 × 6 = 960, plus the event's own objects.
exports.FIRST_SETS_PAGE_SIZE = 60
exports.FIRST_ENTRANTS_PAGE_SIZE = 80

// Page sizes from the config (whose values are strings), falling back to the defaults
exports.pageSizes = (config) => {
	const size = (value, fallback) => {
		const n = parseInt(value, 10)
		return n > 0 ? n : fallback
	}
	return {
		sets: size(config?.startggSetsPageSize, exports.DEFAULT_SETS_PAGE_SIZE),
		entrants: size(config?.startggEntrantsPageSize, exports.DEFAULT_ENTRANTS_PAGE_SIZE),
	}
}

// The event from a response, or an error with start.gg's reason when there is none
const eventFrom = (result, eventId) => {
	const event = result?.data?.event
	if (!event) {
		const reason = result?.errors?.[0]?.message || result?.message || "no event returned"
		throw new Error(`start.gg: ${reason} (event ${eventId})`)
	}
	return event
}

/* The event's details plus the first page of its sets and of its entrants, in one
   request: a small event needs no other. Each list's pageInfo.total counts the nodes
   its query matches, so it says whether more pages are needed. Rejects if the
   request fails or start.gg returns no event.
   The cost also grows with the participants per entrant, so a team event can go over
   the limit here: getEventInfo tells whether that's the reason. */
exports.getEventFirstPage = async (eventId, setsPerPage, entrantsPerPage) => {
	const result = await this.startggFetch({
		query: `
			query EventFirstPage($eventId: ID!, $setsPerPage: Int!, $entrantsPerPage: Int!) {
				event(id: $eventId) {
					name
					type
					teamRosterSize { maxPlayers }
					numEntrants
					tournament { name slug endAt }
					sets(page: 1, perPage: $setsPerPage, ${SETS_ARGS}) {
						pageInfo { total }
						nodes { ${SET_FIELDS} }
					}
					entrants(query: { page: 1, perPage: $entrantsPerPage }) {
						pageInfo { total }
						nodes { ${ENTRANT_FIELDS} }
					}
				}
			}
		`,
		variables: { eventId, setsPerPage, entrantsPerPage },
	})
	return eventFrom(result, eventId)
}

// Only the event's name and the fields isSinglesEvent needs
exports.getEventInfo = async (eventId) => {
	const result = await this.startggFetch({
		query: `
			query EventInfo($eventId: ID!) {
				event(id: $eventId) {
					name
					type
					teamRosterSize { maxPlayers }
					tournament { name }
				}
			}
		`,
		variables: { eventId },
	})
	return eventFrom(result, eventId)
}

// One page of an event's completed sets. Rejects if the page can't be fetched, so an
// import never silently misses sets.
exports.getEventSetsPage = async (eventId, page, perPage) => {
	const result = await this.startggFetch({
		query: `
			query EventSets($eventId: ID!, $page: Int!, $perPage: Int!) {
				event(id: $eventId) {
					sets(page: $page, perPage: $perPage, ${SETS_ARGS}) {
						nodes { ${SET_FIELDS} }
					}
				}
			}
		`,
		variables: { eventId, page, perPage },
	})
	return eventFrom(result, eventId).sets.nodes
}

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

// One page of an event's entrants. Rejects if the page can't be fetched.
exports.getEventEntrantsPage = async (eventId, page, perPage) => {
	const result = await this.startggFetch({
		query: `
			query EventEntrants($eventId: ID!, $page: Int!, $perPage: Int!) {
				event(id: $eventId) {
					entrants(query: { page: $page, perPage: $perPage }) {
						nodes { ${ENTRANT_FIELDS} }
					}
				}
			}
		`,
		variables: { eventId, page, perPage },
	})
	return eventFrom(result, eventId).entrants.nodes
}