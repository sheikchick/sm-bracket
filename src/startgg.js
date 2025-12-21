const logging = require("./logging.js");

const STATEARRAY = "[3]"

exports.getTournamentEvents = (tournamentSlug) => new Promise((resolve, reject) => {
	fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + config.startggApiKey,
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
	})
		.then((res) => res.json())
		.then((result) => {
			resolve(result.data.tournament)
		})
		.catch((e) => {
			console.error(e)
			reject()
		})
});

exports.getEventData = (eventID) => new Promise((resolve, reject) => {
	fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + config.startggApiKey,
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
	})
		.then((res) => res.json())
		.then((result) => {
			logging.output(JSON.stringify(result))
			resolve(result.data.event)
		});
});

exports.getEventSetsPage = (eventID, page) => new Promise((resolve, reject) => {
	fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + config.startggApiKey,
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
				perPage: config.pageSize
			},
		}),
	})
		.then((res) => res.json())
		.then((result) => {
			logging.output(JSON.stringify(result))
			resolve(result)
		})
		.catch((e) => {
			logging.output(e)
			reject()
		})
});

exports.getSet = (setID) => new Promise((resolve, reject) => {
	fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + config.startggApiKey,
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
	})
		.then((res) => res.json())
		.then((result) => {
			logging.output(JSON.stringify(result))
			resolve(result)
		});
});

exports.getEventAttendeePage = (eventID, page) => new Promise((resolve, reject) => {
	fetch('https://api.start.gg/gql/alpha', {
		method: 'POST',
		headers: {
			'Authorization': 'Bearer ' + config.startggApiKey,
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
				perPage: config.pageSize
			},
		}),
	})
		.then((res) => res.json())
		.then((result) => {
			logging.output(JSON.stringify(result))
			resolve(result)
		});
});