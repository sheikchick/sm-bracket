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
var info = null
database.initDB(global.config.database).then(async () => {
    info = setInterval(() => {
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
    clearInterval(info)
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
    // Stop the progress messages, or they would keep the worker running
    clearInterval(info)
    parentPort.postMessage({
        error: true,
        completed: true,
        // Shown in the task panel when the event was refused, e.g. a teams event
        reason: e instanceof UnsupportedEventError ? e.message : undefined
    });
    logging.outputError("Error when adding tournament")
    console.error(e)
})

// Player slug for an entrant: the start.gg user discriminator, or for entrants without
// an account the entrant id in hex, padded to 9 chars so it can't collide with a discriminator
const entrantSlug = (entrant) => entrant.participants[0].user?.discriminator || String(entrant.id.toString(16)).padStart(9, "0")

class UnsupportedEventError extends Error { }

const addTournament = async (eventId) => {
    var eventData = await startgg.getEventData(eventId)
    if (!eventData) {
        throw new Error(`start.gg returned no event for id ${eventId}`)
    }
    // Checked here as well as in the Add dialog, so every way of queueing an event is covered
    if (!startgg.isSinglesEvent(eventData)) {
        throw new UnsupportedEventError(`${eventData?.name || `Event ${eventId}`} is not a 1v1 event`)
    }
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
    await database.addEvent({
        id: eventId,
        tournamentSlug: tournamentSlug,
        name: eventData.name,
        attendees: eventData.numEntrants
    })

    logging.output(`Adding ${eventData.tournament.name} - ${eventData.name}`)

    const sggPromises = []
    for (let sPage = 1; sPage <= maxSetPages; sPage++) {
        sggPromises.push(startgg.getEventSetsPage(eventId, sPage).then((eventResult) => {
            if (!eventResult?.data?.event) {
                return
            }
            return Promise.all(eventResult.data.event.sets.nodes.map((set) => {
                /* Some start.gg tournaments are broken beyond belief (ie: LSTF) so we need to check both entrants actually exist */
                if (set.displayScore !== "DQ" && !set.slots.some(slot => slot.entrant === null) && set.slots.length >= 2) {
                    let e1 = set.slots[0].entrant
                    let e2 = set.slots[1].entrant
                    let p1 = e1.participants[0]
                    database.addPlayer({
                        slug: entrantSlug(e1),
                        name: p1.gamerTag || e1.name || "",
                        country: p1.user?.location?.country || p1.contactInfo?.country || ""
                    })
                    let p2 = e2.participants[0]
                    database.addPlayer({
                        slug: entrantSlug(e2),
                        name: p2.gamerTag || e2.name || "",
                        country: p2.user?.location?.country || p2.contactInfo?.country || ""
                    })
                    //Return the progress of addMatch which is the important thing to count
                    return database.addMatch({
                        matchId: set.id,
                        tournamentSlug: tournamentSlug,
                        eventId: eventId,
                        phase: set.phaseGroup.phase.name,
                        round: set.fullRoundText,
                        p1Slug: entrantSlug(e1),
                        p2Slug: entrantSlug(e2),
                        winner: set.winnerId === e1.id ? 1 : 2,
                        date: set.completedAt,
                        ignore: false
                    }, () => { global.numSets++ })
                } else {
                    global.numSets++
                    return
                }
            }))
        }))
    }
    for (let aPage = 1; aPage <= maxAttendeePages; aPage++) {
        sggPromises.push(startgg.getEventAttendeePage(eventId, aPage).then((eventResult) => {
            if (!eventResult?.data?.event) {
                return
            }
            return Promise.all(eventResult.data.event.entrants.nodes.map((entrant) => {
                if (entrant?.standing?.placement && !entrant?.isDisqualified) {
                    let p = entrant.participants[0]
                    let slug = entrantSlug(entrant)
                    database.addPlayer({
                        slug: slug,
                        name: p.gamerTag || entrant.name || "",
                        country: p.user?.location?.country || p.contactInfo?.country || ""
                    })
                    return database.addPlacing({
                        playerSlug: slug,
                        tournamentSlug: tournamentSlug,
                        eventId: eventId,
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
    await Promise.all(sggPromises)
    await database.removeEmptyLegacyEvent(tournamentSlug)
}
