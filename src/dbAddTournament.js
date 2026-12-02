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
            name: global.eventName,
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
        name: global.eventName,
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
        name: global.eventName,
        error: true,
        completed: true,
        // Shown in the task panel and in a bulk import's list of failed events
        reason: e?.message || String(e)
    });
    logging.outputError(`Error when adding event ${workerData.id}: ${e?.message || e}`)
    console.error(e)
})

// Player slug for an entrant: the start.gg user discriminator, or for entrants without
// an account the entrant id in hex, padded to 9 chars so it can't collide with a discriminator
const entrantSlug = (entrant) => entrant.participants[0].user?.discriminator || String(entrant.id.toString(16)).padStart(9, "0")

class UnsupportedEventError extends Error { }

/* Every node of one of the event's paged lists (sets or entrants). `first` is the
   first page from the first request. If it holds all `total` nodes it's used as is.
   Otherwise every page is fetched at full size: pages are numbered in perPage steps,
   so a smaller first page doesn't line up with them. That costs as many requests as
   fetching only the rest would. onNodes(count) is called as each page arrives. */
const fetchAllNodes = async (first, total, pageSize, fetchPage, onNodes) => {
    if (first.length >= total) {
        onNodes(first.length)
        return first
    }
    const pages = Math.ceil(total / pageSize)
    const results = await Promise.all(Array.from({ length: pages }, (_, i) =>
        fetchPage(i + 1, pageSize).then((nodes) => {
            onNodes(nodes.length)
            return nodes
        })
    ))
    return results.flat()
}

const addTournament = async (eventId) => {
    const pageSizes = startgg.pageSizes(global.config)
    // Checked here as well as in the Add dialog, so every way of queueing an event is covered
    const checkSingles = (event) => {
        global.eventName = `${event.tournament.name} - ${event.name}`
        if (!startgg.isSinglesEvent(event)) {
            throw new UnsupportedEventError(`${global.eventName} is not a 1v1 event`)
        }
    }
    let event
    try {
        event = await startgg.getEventFirstPage(
            eventId,
            Math.min(pageSizes.sets, startgg.FIRST_SETS_PAGE_SIZE),
            Math.min(pageSizes.entrants, startgg.FIRST_ENTRANTS_PAGE_SIZE)
        )
    } catch (e) {
        // A team event's entrants cost more and can push the first request over
        // start.gg's limit: report that it isn't 1v1 rather than the limit error
        const info = await startgg.getEventInfo(eventId).catch(() => null)
        if (info) checkSingles(info)
        throw e
    }
    checkSingles(event)
    global.maxSets = event.sets.pageInfo.total
    global.numSets = 0
    global.maxAttendees = event.entrants.pageInfo.total
    global.numAttendees = 0
    logging.output(`Adding ${global.eventName}`)

    /* Everything is fetched before anything is written. If a page fails, the import
       fails with nothing stored, so the event doesn't look imported and a bulk import
       run again retries it. */
    const [sets, entrants] = await Promise.all([
        fetchAllNodes(event.sets.nodes, event.sets.pageInfo.total, pageSizes.sets,
            (page, perPage) => startgg.getEventSetsPage(eventId, page, perPage),
            (n) => { global.numSets += n }),
        fetchAllNodes(event.entrants.nodes, event.entrants.pageInfo.total, pageSizes.entrants,
            (page, perPage) => startgg.getEventEntrantsPage(eventId, page, perPage),
            (n) => { global.numAttendees += n }),
    ])

    const tournamentSlug = event.tournament.slug.replaceAll("tournament/", "")
    await database.addTournament({
        slug: tournamentSlug,
        name: event.tournament.name,
        date: event.tournament.endAt,
        attendees: event.numEntrants
    })
    await database.addEvent({
        id: eventId,
        tournamentSlug: tournamentSlug,
        name: event.name,
        attendees: event.numEntrants
    })

    // Players are added from the entrants pages, the only ones carrying their details,
    // once each and only if they have a placing or a set
    const entrantsById = new Map(entrants.map((entrant) => [entrant.id, entrant]))
    const addedPlayers = new Set()
    const addEntrantPlayer = async (entrant) => {
        const slug = entrantSlug(entrant)
        if (!addedPlayers.has(slug)) {
            addedPlayers.add(slug)
            const p = entrant.participants[0]
            await database.addPlayer({
                slug: slug,
                name: p.gamerTag || entrant.name || "",
                country: p.user?.location?.country || p.contactInfo?.country || ""
            })
        }
        return slug
    }

    for (const entrant of entrants) {
        if (entrant.standing?.placement && !entrant.isDisqualified) {
            await database.addPlacing({
                playerSlug: await addEntrantPlayer(entrant),
                tournamentSlug: tournamentSlug,
                eventId: eventId,
                placement: entrant.standing.placement
            }, () => { })
        }
    }

    let unknownEntrants = 0
    for (const set of sets) {
        /* Some start.gg tournaments are broken beyond belief (ie: LSTF) so we need to check both entrants actually exist */
        if (set.displayScore === "DQ" || set.slots.length < 2) {
            continue
        }
        const e1 = entrantsById.get(set.slots[0].entrant?.id)
        const e2 = entrantsById.get(set.slots[1].entrant?.id)
        if (!e1 || !e2) {
            // An empty slot, or an entrant missing from the entrants pages
            if (set.slots[0].entrant && set.slots[1].entrant) unknownEntrants++
            continue
        }
        await database.addMatch({
            matchId: set.id,
            tournamentSlug: tournamentSlug,
            eventId: eventId,
            phase: set.phaseGroup.phase.name,
            round: set.fullRoundText,
            p1Slug: await addEntrantPlayer(e1),
            p2Slug: await addEntrantPlayer(e2),
            winner: set.winnerId === e1.id ? 1 : 2,
            date: set.completedAt,
            ignore: false
        }, () => { })
    }
    if (unknownEntrants > 0) {
        logging.output(`Skipped ${unknownEntrants} sets of ${global.eventName} whose entrants weren't in its entrant list`)
    }
    await database.removeEmptyLegacyEvent(tournamentSlug)
}
