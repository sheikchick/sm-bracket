const fs = require("fs");
const cliProgress = require('cli-progress');
const path = require('path');

const startgg = require("./startgg.js");
const database = require("./database.js");
const logging = require("./logging.js");

exports.addTournament = (eventID, multiBar, attempt = 1) => {
    startgg.getEventData(eventID).then((eventData) => {
        const maxTournamentPages = Math.ceil(eventData.sets.pageInfo.total / config.pageSize);
        const maxAttendeePages = Math.ceil(eventData.entrants.pageInfo.total / config.pageSize);
        database.addTournament({
            slug: eventData.tournament.slug,
            name: eventData.tournament.name,
            date: eventData.tournament.endAt,
            attendees: eventData.numEntrants
        })

        logging.log(`Adding ${eventData.tournament.name} - ${eventData.name}`)

        for (let tPage = 1; tPage <= maxTournamentPages; tPage++) {
            startgg.getEventSetsPage(eventID, tPage).then(async (eventResult) => {
                await Promise.all(eventResult.data.event.sets.nodes.map((set) => {
                    if (set.displayScore !== "DQ") {
                        /* Add players whilst mapping just in case */
                        database.addPlayer({
                            slug: set.slots[0].entrant.participants[0].user?.discriminator || "00000000",
                            name: set.slots[0].entrant.participants[0].gamerTag || set.slots[0].entrant.name
                        })
                        database.addPlayer({
                            slug: set.slots[1].entrant.participants[0].user?.discriminator || "00000000",
                            name: set.slots[1].entrant.participants[0].gamerTag || set.slots[1].entrant.name
                        })
                        //Return the progress of addMatch which is the important thing to count
                        return database.addMatch({
                            matchID: set.id,
                            tournamentSlug: tournamentSlug,
                            phase: set.phaseGroup.phase.name,
                            round: set.fullRoundText,
                            p1slug: set.slots[0].entrant.participants[0].user?.discriminator || "00000000",
                            p2slug: set.slots[1].entrant.participants[0].user?.discriminator || "00000000",
                            winner: set.winnerId === set.slots[0].entrant.id ? 1 : 2,
                            ignore: false
                        })
                    } else {
                        return
                    }
                }))
                logging.log(`TOURNAMENT: ${eventResult.data.event.sets.nodes.length}/${maxTournamentPages}`)
            })
        }
        for (let aPage = 1; aPage <= maxAttendeePages; aPage++) {
            startgg.getEventAttendeePage(eventID, aPage).then(async (eventResult) => {
                await Promise.all(eventResult.data.event.entrants.nodes.map((entrant) => {
                    if (entrant?.standing?.placement && !entrant?.isDisqualified) {
                        database.addPlayer({
                            slug: entrant.participants[0].user?.discriminator || "00000000",
                            name: entrant.participants[0].gamerTag || entrant.name
                        })
                        return database.addPlacing({
                            playerSlug: entrant.participants[0].user?.discriminator || "00000000",
                            tournamentSlug: tournamentSlug,
                            placement: entrant.standing.placement
                        }, attendeeBar)
                    } else {
                        return
                    }
                }))
                logging.log(`ATTENDEES: ${eventResult.data.event.entrants.nodes.length}/${maxTournamentPages}`)
            })
        }
    })
}

exports.addTournamentO = (tournamentSlug, multiBar, attempt = 1) => {
    startgg.getTournamentEvents(tournamentSlug).then((tournamentResult) => {
        console.log(`\n${"-".repeat(tournamentResult.name.length)}\n${tournamentResult.name}\n${"-".repeat(tournamentResult.name.length)}`)
        let i = 0
        for (let event of tournamentResult.events) {
            console.log(`[${++i}] ${event.name}`)
        }
        rl.question(`\nPlease select an event:\n`, (eventNo) => {
            let event = tournamentResult.events[parseInt(eventNo) - 1]
            let index = parseInt(eventNo) - 1
            startgg.getEventData(event.id).then((eventData) => {
                const maxTournamentPages = Math.ceil(eventData.sets.pageInfo.total / config.pageSize);
                const maxAttendeePages = Math.ceil(eventData.entrants.pageInfo.total / config.pageSize);
                database.addTournament({
                    slug: tournamentSlug,
                    name: tournamentResult.name,
                    date: tournamentResult.endAt,
                    attendees: eventData.entrants.pageInfo.total

                })

                console.log(`${"-".repeat(event.name.length)}\n${event.name}\n${"-".repeat(event.name.length)}`)

                const matchBar = multiBar.create(eventData.sets.pageInfo.total, 0, {}, {
                    format: 'Matches   | {bar} {percentage}% || {value}/{total} matches',
                    barCompleteChar: '\u2588',
                    barIncompleteChar: '\u2591'
                });
                for (let tPage = 1; tPage <= maxTournamentPages; tPage++) {
                    startgg.getEventSetsPage(tournamentResult.events[index].id, tPage).then((eventResult) => {
                        for (let set of eventResult.data.event.sets.nodes) {
                            if (set.displayScore !== "DQ") {
                                database.addPlayer({
                                    slug: set.slots[0].entrant.participants[0].user?.discriminator || "00000000",
                                    name: set.slots[0].entrant.participants[0].gamerTag || set.slots[0].entrant.name
                                })
                                database.addPlayer({
                                    slug: set.slots[1].entrant.participants[0].user?.discriminator || "00000000",
                                    name: set.slots[1].entrant.participants[0].gamerTag || set.slots[1].entrant.name
                                })
                                database.addMatch({
                                    matchID: set.id,
                                    tournamentSlug: tournamentSlug,
                                    phase: set.phaseGroup.phase.name,
                                    round: set.fullRoundText,
                                    p1slug: set.slots[0].entrant.participants[0].user?.discriminator || "00000000",
                                    p2slug: set.slots[1].entrant.participants[0].user?.discriminator || "00000000",
                                    winner: set.winnerId === set.slots[0].entrant.id ? 1 : 2,
                                    ignore: false
                                }, matchBar)
                            } else {
                                matchBar.increment()
                            }
                        }
                    })
                }
                const attendeeBar = multiBar.create(eventData.entrants.pageInfo.total, 0, {}, {
                    format: 'Attendees | {bar} {percentage}% || {value}/{total} attendees',
                    barCompleteChar: '\u2588',
                    barIncompleteChar: '\u2591'
                });
                for (let aPage = 1; aPage <= maxAttendeePages; aPage++) {
                    startgg.getEventAttendeePage(tournamentResult.events[index].id, aPage).then((eventResult) => {
                        for (let entrant of eventResult.data.event.entrants.nodes) {
                            if (entrant?.standing?.placement && !entrant?.isDisqualified) {
                                database.addPlayer({
                                    slug: entrant.participants[0].user?.discriminator || "00000000",
                                    name: entrant.participants[0].gamerTag || entrant.name
                                })
                                database.addPlacing({
                                    playerSlug: entrant.participants[0].user?.discriminator || "00000000",
                                    tournamentSlug: tournamentSlug,
                                    placement: entrant.standing.placement
                                }, attendeeBar)
                            } else {
                                attendeeBar.increment()
                            }
                        }
                    })
                }
            })
        })
    })
        .catch((e) => {
            if (attempt < 2) {
                console.error("Error processing tournament, retrying...")
                processAddTournament(tournamentSlug, multiBar, 2)
            } else {
                console.error("Error processing tournament")
                console.error(e)
                multiBar.stop()
            }
        })
}

function removeTournmament() {
    const multiBar = new cliProgress.MultiBar({
        clearOnComplete: false,
        hideCursor: true,
        stopOnComplete: true
    });
    multiBar.on("stop", () => {
        console.log("\nFinished!")
        start()
    })
    console.log(`-----------------\nRemove tournament\n-----------------`)
    rl.question(
        `Please enter the start.gg tournament URL / slug:\n`, (tournamentSlug) => {
            tournamentSlug = ["http://", "https://"].some((word) => tournamentSlug.startsWith(word))
                ? extractSlug(tournamentSlug)
                : tournamentSlug
            database.deleteTournament(tournamentSlug).then(() => {
                console.log("\nFinished!")
                start()
            }).catch((e) => {
                console.error(e)
                start()
            })
        })
}

function addMultipleTournaments() {
    console.log(`--------------\nAdd mutliple tournaments\n--------------`)
    rl.question(
        `Please enter the filename containing the list of tournaments:\n`, (filePath) => {
            fs.readFile(path.join(process.cwd(), filePath), async function (err, data) {
                if (err) {
                    console.error(err)
                    start()
                } else {
                    var tournaments = data.toString().split("\n");
                    for (let tournament of tournaments) {
                        tournament = ["http://", "https://"].some((word) => tournament.startsWith(word))
                            ? extractSlug(tournament)
                            : tournament
                        await addTournamentWrapper(tournament.replaceAll("\r", ""))
                    }
                    console.log(`Added ${tournaments} tournaments`)
                    start()
                }
            });
        })
}

const addTournamentWrapper = (tournament) => new Promise((resolve, reject) => {
    const multiBar = new cliProgress.MultiBar({
        clearOnComplete: false,
        hideCursor: true,
        stopOnComplete: true
    });
    multiBar.on("stop", () => {
        resolve()
    })
    processAddTournament(tournament, multiBar)
})

exports.extractSlug = (slug) => {
    try {
        if (!["http://", "https://"].some((word) => slug.startsWith(word))) {
            return (slug)
        }
        let splitUrl = slug.split("/")
        if (splitUrl[3] === "tournament") {
            return (splitUrl[4])
        } else {
            return (splitUrl[3])
        }
    } catch (e) {
        console.error("Malformed tournament slug: '" + slug + "'")
        console.error(e)
        return ("")
    }
}