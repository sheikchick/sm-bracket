var Bottleneck = require("bottleneck/es5");

const logging = require("./logging.js");

const STATEARRAY = "[3]"

global.sggFetchTimestamp = 0

const startggLimiter = new Bottleneck({
	reservoir: 79, /* start.gg has a cap of 80 requests/min, 1 below for safety */
	reservoirRefreshAmount: 79,
	reservoirRefreshAmount: 60 * 1000,
	maxConcurrent: 10 /* needed for consistency */
})

exports.getTournamentEvents = (tournamentSlug) => new Promise((resolve, reject) => {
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
			logging.output(`getTournamentEvents(${tournamentSlug})`)
			resolve(result.data.tournament)
		})
		.catch((e) => {
			console.error(e)
			reject()
		})
});

exports.getEventData = (eventID) => new Promise((resolve, reject) => {
	startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			query: `
				query EventMatches($eventID: ID!){
					event(id: $eventID){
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
				eventID: eventID
			},
		}),
	}))
		.then((res) => res.json())
		.then((result) => {
			logging.output(`getEventData(${eventID})`)
			resolve(result.data.event)
		});
});

exports.getEventSetsPage = (eventID, page, attempt = 1) => new Promise((resolve, reject) => {
	startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			query: `
				query EventMatches($eventID: ID!, $page: Int!, $perPage: Int!){
					event(id: $eventID){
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
											user {
												discriminator
											}
										}
									}
								}
								displayScore
								winnerId
							}
						}
					}
				}
			`,
			variables: {
				eventID: eventID,
				page: page,
				perPage: global.config.startggPageSize
			},
		}),
	}))
		.then((res) => res.json())
		.then((result) => {
			logging.output(`getEventSetsPage(${eventID}, ${page})`)
			resolve(result)
		})
		.catch((e) => {
			logging.output(e)
			if (attempt === 1) {
				this.getEventSetsPage(eventID, page, 2).then((resp) => {
					resolve(resp)
				}).catch(() => {
					resolve()
				})
			} else {
				resolve()
			}
		})
});

exports.getSet = (setID) => new Promise((resolve, reject) => {
	startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			query: `
				query Set($setID: ID!){
					set(id: $setID){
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
									user {
										discriminator
									}
								}
							}
						}
						winnerId
					}
				}
			`,
			variables: {
				setID: setID,
			},
		}),
	}))
		.then((res) => res.json())
		.then((result) => {
			logging.output(`getSet(${setID})`)
			resolve(result)
		});
});

exports.getEventAttendeePage = (eventID, page, attempt = 1) => new Promise((resolve, reject) => {
	startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + global.config.startggApiKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			query: `
				query EventMatches($eventID: ID!, $page: Int!, $perPage: Int!){
					event(id: $eventID){
						entrants(query:{page: $page, perPage: $perPage}) {
							nodes {
								name
								isDisqualified
								participants{
									gamerTag
									user {
										discriminator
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
				eventID: eventID,
				page: page,
				perPage: global.config.startggPageSize
			},
		}),
	}))
		.then((res) => res.json())
		.then((result) => {
			logging.output(`getEventAttendeePage(${eventID}, ${page})`)
			resolve(result)
		})
		.catch((e) => {
			logging.output(e)
			if (attempt === 1) {
				this.getEventAttendeePage(eventID, page, 2).then((resp) => {
					resolve(resp)
				}).catch(() => {
					resolve()
				})
			} else {
				resolve()
			}
		})
});