const readline = require('node:readline');
const cliProgress = require('cli-progress');
const serverConfig = require("./config.js");

const startgg = require("./startgg.js");
const database = require("./database.js");
const logging = require("./logging.js");

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

if (require.main == module) {
    if (process.argv.length < 3) {
        console.log("Usage: npm start databaseName")
        process.exit(9)
    } else {
        serverConfig.read(() => {
            database.initDB(process.argv[2].replaceAll(".db", "")).then(() => {
                start()
            }).catch((e) => {
                console.error(e)
                process.exit()
            })
        });
    }
}

function start() {
    console.log("\n------------------")
    console.log("[1] Add Tournament")
    console.log("[2] Delete tournament")
    console.log("[3] Export H2H")
    console.log("[0] Exit\n")
    rl.question(`Please select an option:\n`, (response) => {
        try {
            switch (parseInt(response)) {
                case 1:
                    addTournament()
                    break
                case 2:
                    removeTournmament()
                    break
                case 3:
                    database.exportH2H(process.argv[2]).then(() => {
                        start()
                    })
                    .catch((e) => {
                        console.error(e)
                        start()
                    })
                    break
                case 0:
                    process.exit(0)
                default:
                    start()
            }
        } catch (err) {
            start()
        }
    })
}

function addTournament() {
    const multiBar = new cliProgress.MultiBar({
        clearOnComplete: false,
        hideCursor: true,
        stopOnComplete: true
    });
    multiBar.on("stop", () => {
        console.log("\nFinished!")
        start()
    })
    console.log(`--------------\nAdd tournament\n--------------`)
    rl.question(
        `Please enter the start.gg tournament URL / slug:\n`, (tournamentSlug) => {
            tournamentSlug = ["http://", "https://"].some((word) => tournamentSlug.startsWith(word))
                ? extractSlug(tournamentSlug)
                : tournamentSlug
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
                        const maxTournamentPages = Math.ceil(eventData.sets.pageInfo.total / 10);
                        const maxAttendeePages = Math.ceil(eventData.entrants.pageInfo.total / 10);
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
                                    if (entrant?.standing?.placement) {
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

function extractSlug(url) {
    let splitUrl = url.split("/")
    try {
        if (splitUrl[3] === "tournament") {
            return (splitUrl[4])
        } else {
            return (splitUrl[3])
        }
    } catch (e) {
        console.error("ERROR: Malformed slug")
        console.log("Usage: npm start databaseName")
        process.exit(9)
    }
}