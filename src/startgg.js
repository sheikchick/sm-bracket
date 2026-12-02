var Bottleneck = require("bottleneck/es5");

const logging = require("./logging.js");

const STATEARRAY = "[3]"

global.sggFetchTimestamp = 0

const startggLimiter = new Bottleneck({
	reservoir: 79, /* start.gg has a cap of 80 requests/min, 1 below for safety */
	reservoirRefreshAmount: 79,
	reservoirRefreshInterval: 60 * 1000,
	maxConcurrent: 10 /* needed for consistency */
})

// Sends a raw GraphQL body ({ query, variables }) through the limiter. Resolves with the fetch Response.
exports.startggFetch = (body) => startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
	method: 'POST',
	headers: {
		'Authorization': 'Bearer ' + global.config.startggApiKey,
		'Content-Type': 'application/json',
	},
	body: JSON.stringify(body),
}))

exports.getTournamentEvents =(tournamentSlug) => new Promise((resolve, reject) => {
	if (global.config.startggApiKey) {
		startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
			method: 'POST',
			headers: {
				'Authorization': 'Bearer ' + global.config.startggApiKey,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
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
			}),
		}))
			.then((res) => res.json())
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
	startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			query: `
				query EventMatches($eventId: ID!){
					event(id: $eventId){
						name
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
		}),
	}))
		.then((res) => res.json())
		.then((result) => {
			resolve(result.data.event)
		});
});

exports.getEventSetsPage = (eventId, page, attempt = 1) => new Promise((resolve, reject) => {
	startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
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
		}),
	}))
		.then((res) => res.json())
		.then((result) => {
			resolve(result)
		})
		.catch((e) => {
			if (attempt === 1) {
				this.getEventSetsPage(eventId, page, 2).then((resp) => {
					resolve(resp)
				}).catch(() => {
					resolve()
				})
			} else {
				resolve()
			}
		})
});

exports.getSet = (setId) => new Promise((resolve, reject) => {
	startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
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
		}),
	}))
		.then((res) => res.json())
		.then((result) => {
			resolve(result)
		});
});

exports.getEventAttendeePage = (eventId, page, attempt = 1) => new Promise((resolve, reject) => {
	startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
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
		}),
	}))
		.then((res) => res.json())
		.then((result) => {
			resolve(result)
		})
		.catch((e) => {
			if (attempt === 1) {
				this.getEventAttendeePage(eventId, page, 2).then((resp) => {
					resolve(resp)
				}).catch(() => {
					resolve()
				})
			} else {
				resolve()
			}
		})
});