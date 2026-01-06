const { parentPort, workerData } = require('worker_threads');
const path = require("path")

const startgg = require("./startgg.js");
const database = require("./database.js");
const logging = require("./logging.js")

const IS_DEV = process.env.NODE_ENV === "development"

global.config = workerData.config
global.rootPath = IS_DEV ?
    path.join(__dirname, '..') :
    (process.platform == 'win32' ?
        process.env.PORTABLE_EXECUTABLE_DIR :
        path.dirname(process.env.APPIMAGE)
    );

logging.output("Add Tournament Worker started")
database.initDB(global.config.database).then(async () => {
    const info = setInterval(() => {
        parentPort.postMessage({
            attendees: {
                current: global.numAttendees,
                max: global.maxAttendees
            },
            sets: {
                current: global.numSets,
                max: global.maxSets
            },
            error: false,
            completed: false
        })
    }, 500)
    await addTournament(workerData.id);
    clearTimeout(info)
    parentPort.postMessage({
        attendees: {
            current: global.numAttendees,
            max: global.maxAttendees
        },
        sets: {
            current: global.numSets,
            max: global.maxSets
        },
        error: false,
        completed: true
    });
    logging.output("Add Tournament Worker ended")
}).catch((e) => {
    parentPort.postMessage({
        error: true,
        completed: true
    });
    logging.outputError("Error when adding tournament")
    console.error(e)
})

const addTournament = async (eventID) => {
    var eventData = await startgg.getEventData(eventID)
    global.maxSets = eventData.sets.pageInfo.total
    global.numSets = 0
    global.maxAttendees = eventData.entrants.pageInfo.total
    global.numAttendees = 0
    var tournamentSlug = eventData.tournament.slug.replaceAll("tournament/", "")

    const maxSetPages = Math.ceil(eventData.sets.pageInfo.total / config.startggPageSize);
    const maxAttendeePages = Math.ceil(eventData.entrants.pageInfo.total / config.startggPageSize);
    await database.addTournament({
        slug: tournamentSlug,
        name: eventData.tournament.name,
        date: eventData.tournament.endAt,
        attendees: eventData.numEntrants
    })

    logging.output(`Adding ${eventData.tournament.name} - ${eventData.name}`)

    const sggPromises = []
    for (let sPage = 1; sPage <= maxSetPages; sPage++) {
        sggPromises.push(startgg.getEventSetsPage(eventID, sPage).then((eventResult) => {
            if(eventResult.data.hasOwnProperty("event")) {
            return Promise.all(eventResult.data.event.sets.nodes.map((set) => {
                /* Some start.gg tournaments are broken beyond belief (ie: LSTF) so we need to check both entrants actually ecist */
                if (set.displayScore !== "DQ" && !set.slots.some(slot => slot.entrant === null) && set.slots.length >= 2) {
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
                        date: set.completedAt,
                        ignore: false
                    }, () => { global.numSets++ })
                } else {
                    global.numSets++
                    return
                }
            }))
        } else {

        }
        }))
    }
    for (let aPage = 1; aPage <= maxAttendeePages; aPage++) {
        sggPromises.push(startgg.getEventAttendeePage(eventID, aPage).then((eventResult) => {
            return Promise.all(eventResult.data.event.entrants.nodes.map((entrant) => {
                if (entrant?.standing?.placement && !entrant?.isDisqualified) {
                    database.addPlayer({
                        slug: entrant.participants[0].user?.discriminator || "00000000",
                        name: entrant.participants[0].gamerTag || entrant.name
                    })
                    return database.addPlacing({
                        playerSlug: entrant.participants[0].user?.discriminator || "00000000",
                        tournamentSlug: tournamentSlug,
                        placement: entrant.standing.placement
                    }, () => {
                        global.numAttendees++;
                    })
                } else {
                    global.numAttendees++;
                    return
                }
            }))
        }))
    }
    return Promise.all(sggPromises)
}