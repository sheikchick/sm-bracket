const fs = require("node:fs/promises");
const path = require('path');

const logging = require("./logging.js");
const { start } = require('repl');

var db;

exports.CSVDIRECTORY = "csv/";
exports.DBDIRECTORY = "data/";

exports.initDB = (name) => new Promise((resolve, reject) => {
    dbName = name
    db = require("better-sqlite3")(path.join(global.rootPath, this.DBDIRECTORY, `${name}.db`))
    db.pragma('journal_mode = WAL');
    try {
        db.prepare(`
            CREATE TABLE if NOT EXISTS Player (
                slug CHAR(8) PRIMARY KEY,
                name TEXT,
                country TEXT,
                character INTEGER,
                rating INTEGER,
                ignore BOOLEAN
            )`).run()
        db.prepare(`
            CREATE TABLE if NOT EXISTS NameAlias (
                slug CHAR(8),
                name TEXT,
                PRIMARY KEY (slug, name),
                FOREIGN KEY (slug) REFERENCES Player(slug)
            )`).run()
        db.prepare(`
            CREATE TABLE if NOT EXISTS SlugAlias (
                mappedSlug CHAR(8) PRIMARY KEY,
                mainSlug CHAR(8) NOT NULL,
                FOREIGN KEY (mainSlug) REFERENCES Player(slug)
            )`).run()
        db.prepare(`
            CREATE TABLE if NOT EXISTS Tournament (
                slug TEXT PRIMARY KEY,
                name TEXT,
                date TEXT,
                attendees INTEGER
            )`).run()
        db.prepare(`
            CREATE TABLE if NOT EXISTS Match (
                matchId TEXT PRIMARY KEY,
                tournamentSlug TEXT,
                eventId TEXT,
                phase TEXT,
                round TEXT,
                p1Slug CHAR(8),
                p2Slug CHAR(8),
                winner INTEGER,
                date INTEGER,
                ignore BOOLEAN,
                FOREIGN KEY (tournamentSlug) REFERENCES Tournament(slug),
                FOREIGN KEY (eventId) REFERENCES Event(id),
                FOREIGN KEY (p1Slug) REFERENCES Player(slug),
                FOREIGN KEY (p1Slug) REFERENCES Player(slug)
            )`).run()
        db.prepare(`
            CREATE TABLE if NOT EXISTS Event (
                id TEXT PRIMARY KEY,
                tournamentSlug TEXT NOT NULL,
                name TEXT,
                attendees INTEGER,
                FOREIGN KEY (tournamentSlug) REFERENCES Tournament(slug)
            )`).run()
        db.prepare(`
            CREATE TABLE if NOT EXISTS TournamentPlacing (
                playerSlug CHAR(8),
                tournamentSlug TEXT,
                eventId TEXT,
                placement INTEGER,
                PRIMARY KEY (playerSlug, eventId),
                FOREIGN KEY (playerSlug) REFERENCES Player(slug),
                FOREIGN KEY (tournamentSlug) REFERENCES Tournament(slug),
                FOREIGN KEY (eventId) REFERENCES Event(id)
            );`).run()
        migrateToEvents()
        logging.output(`${name}.db initialized`)
        resolve()
    } catch (err) {
        logging.output(`${name}.db failed to initialize`)
        console.error(err)
        reject()
    }
});

/* Databases made before events were tracked have one event per tournament, with no
   event id stored. Each of those tournaments gets a stand-in event with the id
   LEGACY_EVENT_PREFIX + tournament slug, and its matches and placings are moved to it.
   Importing the real event later takes its matches over (see addMatch), and
   removeEmptyLegacyEvent then deletes the stand-in. */
const LEGACY_EVENT_PREFIX = "legacy-"
exports.LEGACY_EVENT_PREFIX = LEGACY_EVENT_PREFIX
const LEGACY_EVENT_NAME = "Earlier import (event not recorded)"

const hasColumn = (table, column) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)

const migrateToEvents = () => {
    const matchNeedsMigration = !hasColumn("Match", "eventId")
    const placingNeedsMigration = !hasColumn("TournamentPlacing", "eventId")
    if (!matchNeedsMigration && !placingNeedsMigration) {
        return
    }
    db.transaction(() => {
        db.prepare(`INSERT OR IGNORE INTO Event(id, tournamentSlug, name, attendees)
            SELECT ? || slug, slug, ?, attendees FROM Tournament`).run(LEGACY_EVENT_PREFIX, LEGACY_EVENT_NAME)
        if (matchNeedsMigration) {
            db.prepare(`ALTER TABLE Match ADD COLUMN eventId TEXT REFERENCES Event(id)`).run()
            db.prepare(`UPDATE Match SET eventId = ? || tournamentSlug WHERE eventId IS NULL`).run(LEGACY_EVENT_PREFIX)
        }
        if (placingNeedsMigration) {
            // The primary key changes, so the table has to be rebuilt
            db.prepare(`
                CREATE TABLE TournamentPlacing_new (
                    playerSlug CHAR(8),
                    tournamentSlug TEXT,
                    eventId TEXT,
                    placement INTEGER,
                    PRIMARY KEY (playerSlug, eventId),
                    FOREIGN KEY (playerSlug) REFERENCES Player(slug),
                    FOREIGN KEY (tournamentSlug) REFERENCES Tournament(slug),
                    FOREIGN KEY (eventId) REFERENCES Event(id)
                )`).run()
            db.prepare(`INSERT INTO TournamentPlacing_new(playerSlug, tournamentSlug, eventId, placement)
                SELECT playerSlug, tournamentSlug, ? || tournamentSlug, placement FROM TournamentPlacing`).run(LEGACY_EVENT_PREFIX)
            db.prepare(`DROP TABLE TournamentPlacing`).run()
            db.prepare(`ALTER TABLE TournamentPlacing_new RENAME TO TournamentPlacing`).run()
        }
    })()
    logging.output(`Migrated ${dbName}.db to store events`)
}

/*
    ADD VALUES
*/

exports.addTournament = (tournament) => new Promise((resolve, reject) => {
    try {
        // A tournament is added again for each of its events: keep the row, refresh its details
        db.prepare(`INSERT INTO Tournament(slug, name, date, attendees) VALUES (?,?,?,?)
            ON CONFLICT(slug) DO UPDATE SET name = excluded.name, date = excluded.date`)
            .run(
                tournament.slug,
                tournament.name,
                tournament.date,
                tournament.attendees
            )
        resolve()
    } catch (err) {
        console.error(err)
        resolve(err)
    }
})

exports.addEvent = (event) => new Promise((resolve, reject) => {
    try {
        db.prepare(`INSERT INTO Event(id, tournamentSlug, name, attendees) VALUES (?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET tournamentSlug = excluded.tournamentSlug, name = excluded.name, attendees = excluded.attendees`)
            .run(
                String(event.id),
                event.tournamentSlug,
                event.name,
                event.attendees
            )
        resolve()
    } catch (err) {
        console.error(err)
        resolve(err)
    }
})

exports.addPlayer = (player) => new Promise((resolve, reject) => {
    try {
        player.slug = this.getSlugAlias(player.slug)
        db.prepare(`INSERT INTO Player(slug, name, country, character, rating, ignore) VALUES (?,?,?,?,?,?)`)
            .run(
                player.slug || "00000000",
                player.slug ? player.name : "",
                player.country || "",
                player.character || "",
                player.rating || 0,
                player.ignore ? 0 : 1
            )
        addNameAlias(player);
        resolve()
    } catch (err) {
        resolve(err)
    }
})

exports.updatePlayer = (player) => new Promise((resolve, reject) => {
    try {
        player.slug = this.getSlugAlias(player.slug)
        let dbPlayer = db.prepare(`SELECT * FROM Player WHERE slug = ?`)
            .get(player.slug)
        dbPlayer = { ...dbPlayer, ...player }
        db.prepare(`REPLACE INTO Player(slug, name, country, character, rating, ignore) VALUES (?,?,?,?,?,?)`).run(
            dbPlayer.slug,
            dbPlayer.name,
            dbPlayer.country,
            dbPlayer.character,
            dbPlayer.rating,
            dbPlayer.ignore
        )
        resolve()
    } catch (err) {
        resolve(err)
    }
});

//Faster query for simply updating ratings
exports.updatePlayerRating = (player) => new Promise((resolve, reject) => {
    try {
        player.slug = this.getSlugAlias(player.slug)
        db.prepare(`UPDATE Player SET Rating = ? WHERE slug = ?`)
            .run(
                player.rating,
                player.slug
            )
        resolve()
    } catch (err) {
        resolve(err)
    }
});

const addNameAlias = (player) => {
    try {
        player.slug = this.getSlugAlias(player.slug)
        db.prepare(`INSERT INTO NameAlias(slug, name) VALUES (?,?)`)
            .run(
                player.slug,
                player.name
            )
    } catch (err) {
        console.error(err)
    }
}

exports.getSlugAlias = (slug) => {
    try {
        let row = db.prepare(`SELECT mainSlug FROM SlugAlias WHERE mappedSlug = ?`).get(slug)
        return (row?.mainSlug || slug)
    } catch (err) {
        return (slug)
    }
}

exports.mergePlayer = (mainSlug, mergedSlug, callback) => new Promise((resolve, reject) => {
    try {
        //Replace existing slug aliases
        db.prepare(`UPDATE SlugAlias SET mainSlug = ? WHERE mainSlug = ?`).run(
            mainSlug,
            mergedSlug
        )
        //Set up slug alias
        db.prepare(`INSERT INTO SlugAlias(mainSlug, mappedSlug) VALUES (?,?)`).run(
            mainSlug,
            mergedSlug
        )
        //Updated Match slugs
        db.prepare(`UPDATE Match SET p1Slug = ? WHERE p1Slug = ?`).run(
            mainSlug,
            mergedSlug
        )
        db.prepare(`UPDATE Match SET p2Slug = ? WHERE p2Slug = ?`).run(
            mainSlug,
            mergedSlug
        )
        /*In the event where merged players are two seperate attendees at the same event.
          Theoretically impossible in real-world, but an edge-case that must be handled.*/
        db.prepare(`DELETE FROM Match WHERE p1Slug = ? AND p2Slug = ?`).run(
            mainSlug,
            mainSlug
        )
        //Updated TournamentPlacing slugs
        try {
            db.prepare(`UPDATE TournamentPlacing SET playerSlug = ? WHERE playerSlug = ?`).run(
                mainSlug,
                mergedSlug
            )
        } catch (e) {
            /*Potential for broken PK constraint if merged entrants from same event
              Delete entry for merged player on that occasion*/
            db.prepare(`DELETE FROM TournamentPlacing WHERE playerSlug = ?`).run(
                mergedSlug
            )
        }
        //Updated TournamentPlacing slugs
        try {
            db.prepare(`UPDATE NameAlias SET slug = ? WHERE slug = ?`).run(
                mainSlug,
                mergedSlug
            )
        } catch {
            //who gaf
        }
        //Delete merged player
        db.prepare(`DELETE FROM Player WHERE slug = ?`).run(
            mergedSlug
        )
        resolve(mainSlug)
    } catch (err) {
        console.error(err)
        reject(mergedSlug)
    }
})

exports.addMatch = (match, callback) => new Promise((resolve, reject) => {
    try {
        match.p1Slug = this.getSlugAlias(match.p1Slug)
        match.p2Slug = this.getSlugAlias(match.p2Slug)
        /* A set that is already stored keeps its data but moves to this event. This is how
           re-importing an event takes its sets back from a legacy stand-in event. */
        db.prepare(`INSERT INTO Match(matchId, tournamentSlug, eventId, phase, round, p1Slug, p2Slug, winner, date, ignore) VALUES (?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(matchId) DO UPDATE SET tournamentSlug = excluded.tournamentSlug, eventId = excluded.eventId`)
            .run(
                match.matchId,
                match.tournamentSlug,
                String(match.eventId),
                match.phase,
                match.round,
                match.p1Slug,
                match.p2Slug,
                match.winner,
                match.date,
                match.ignore ? 1 : 0
            )
        callback()
        resolve()
    } catch (err) {
        callback()
        resolve(err)
    }
})

exports.addPlacing = (placing, callback) => new Promise((resolve, reject) => {
    try {
        placing.playerSlug = this.getSlugAlias(placing.playerSlug)
        db.prepare(`REPLACE INTO TournamentPlacing(playerSlug, tournamentSlug, eventId, placement) VALUES (?,?,?,?)`)
            .run(
                placing.playerSlug,
                placing.tournamentSlug,
                String(placing.eventId),
                placing.placement,
            )
        callback()
        resolve()
    } catch (err) {
        callback()
        resolve(err)
    }
})

/*
    DELETE VALUES
*/

exports.deleteTournament = (tournamentSlug) => new Promise((resolve, reject) => {
    try {
        db.transaction(() => {
            db.prepare(`DELETE FROM TournamentPlacing WHERE tournamentSlug = ?`).run(tournamentSlug)
            db.prepare(`DELETE FROM Match WHERE tournamentSlug = ?`).run(tournamentSlug)
            db.prepare(`DELETE FROM Event WHERE tournamentSlug = ?`).run(tournamentSlug)
            db.prepare(`DELETE FROM Tournament WHERE slug = ?`).run(tournamentSlug)
        })()
        resolve()
    } catch (err) {
        console.error(err)
        reject(err)
    }
})

// Deletes one event's sets and placings. The tournament goes too once it has no events left.
const deleteEventNow = (eventId) => {
    eventId = String(eventId)
    const event = db.prepare(`SELECT tournamentSlug FROM Event WHERE id = ?`).get(eventId)
    db.prepare(`DELETE FROM TournamentPlacing WHERE eventId = ?`).run(eventId)
    db.prepare(`DELETE FROM Match WHERE eventId = ?`).run(eventId)
    db.prepare(`DELETE FROM Event WHERE id = ?`).run(eventId)
    if (event) {
        const remaining = db.prepare(`SELECT COUNT(*) AS n FROM Event WHERE tournamentSlug = ?`).get(event.tournamentSlug).n
        if (remaining === 0) {
            db.prepare(`DELETE FROM TournamentPlacing WHERE tournamentSlug = ?`).run(event.tournamentSlug)
            db.prepare(`DELETE FROM Match WHERE tournamentSlug = ?`).run(event.tournamentSlug)
            db.prepare(`DELETE FROM Tournament WHERE slug = ?`).run(event.tournamentSlug)
        }
    }
}

exports.deleteEvent = (eventId) => new Promise((resolve, reject) => {
    try {
        db.transaction(deleteEventNow)(eventId)
        resolve()
    } catch (err) {
        console.error(err)
        reject(err)
    }
})

// After an event import: deletes the tournament's legacy stand-in event if the import took all its sets.
exports.removeEmptyLegacyEvent = (tournamentSlug) => new Promise((resolve, reject) => {
    try {
        const legacyId = LEGACY_EVENT_PREFIX + tournamentSlug
        const sets = db.prepare(`SELECT COUNT(*) AS n FROM Match WHERE eventId = ?`).get(legacyId).n
        const exists = db.prepare(`SELECT 1 FROM Event WHERE id = ?`).get(legacyId)
        if (exists && sets === 0) {
            db.transaction(() => {
                db.prepare(`DELETE FROM TournamentPlacing WHERE eventId = ?`).run(legacyId)
                db.prepare(`DELETE FROM Event WHERE id = ?`).run(legacyId)
            })()
            logging.output(`Replaced the earlier import of ${tournamentSlug} with its event`)
        }
        resolve()
    } catch (err) {
        console.error(err)
        resolve(err)
    }
})

exports.resetPlayerRatings = () => new Promise((resolve, reject) => {
    try {
        db.prepare(`UPDATE Player SET rating = 0`).run()
        resolve()
    } catch (err) {
        console.error(err)
        resolve(err)
    }
});

/*
    GET VALUES
*/

exports.getAllPlayers = () => new Promise((resolve, reject) => {
    try {
        let players = db.prepare(`SELECT * FROM Player ORDER BY name`).all()
        resolve(players)
    } catch (err) {
        console.error(err)
        reject(err)
    }
});

exports.getPlayer = (slug) => new Promise((resolve, reject) => {
    try {
        let player = db.prepare(`SELECT * FROM Player WHERE slug = ?`)
            .get(slug)
        resolve(player)
    } catch (err) {
        console.error(err)
        reject(err)
    }
});

exports.getPlayerMatches = (slug) => new Promise((resolve, reject) => {
    try {
        let matches = db.prepare(`SELECT * FROM Match WHERE p1Slug = ? OR p2Slug = ?`)
            .all(slug, slug)
        resolve(matches)
    } catch (err) {
        console.error(err)
        resolve(err)
    }
});

exports.getPlacingsByPlayer = (slug) => new Promise((resolve, reject) => {
    try {
        let placings = db.prepare(`SELECT * FROM TournamentPlacing WHERE playerSlug = ?`)
            .all(slug)
        resolve(placings)
    } catch (err) {
        console.error(err)
        resolve(err)
    }
});

exports.getPlayerAttendedTournaments = (playerSlug, tournaments) => new Promise((resolve, reject) => {
    try {
        db.prepare(`SELECT * FROM TournamentPlacing WHERE tournamentSlug in ${formatArray(tournaments)} AND playerSlug = ?`)
            .all(
                ...tournaments,
                playerSlug
            )
        resolve()
    } catch (err) {
        console.error(err)
        reject(err)
    }
});

function formatArray(a) {
    return `(?${",?".repeat(a.length - 1)})`
}

exports.getPlayerNameAliases = (slug) => new Promise((resolve, reject) => {
    try {
        let aliases = db.prepare(`SELECT * FROM nameAlias WHERE playerSlug = ?`)
            .all(slug)
        resolve(aliases)
    } catch (err) {
        console.error(err)
        reject(err)
    }
});

exports.getAllTournaments = () => new Promise((resolve, reject) => {
    try {
        let tournaments = db.prepare(`SELECT * FROM Tournament ORDER BY date`).all()
        resolve(tournaments)
    } catch (err) {
        console.error(err)
        reject(err)
    }
});

// Tournaments, newest first, each with its events ({ id, name, attendees, sets }) in .events
exports.getAllTournamentsWithEvents = () => new Promise((resolve, reject) => {
    try {
        let tournaments = db.prepare(`SELECT * FROM Tournament ORDER BY date DESC`).all()
        let events = db.prepare(`
            SELECT Event.id, Event.tournamentSlug, Event.name, Event.attendees,
                (SELECT COUNT(*) FROM Match WHERE Match.eventId = Event.id) AS sets
            FROM Event
            ORDER BY Event.attendees DESC, Event.name`).all()
        let bySlug = {}
        for (let tournament of tournaments) {
            tournament.events = []
            bySlug[tournament.slug] = tournament
        }
        for (let event of events) {
            event.legacy = event.id.startsWith(LEGACY_EVENT_PREFIX)
            bySlug[event.tournamentSlug]?.events.push(event)
        }
        resolve(tournaments)
    } catch (err) {
        console.error(err)
        reject(err)
    }
});

// The ids (strings) of the given events that are already in the database
exports.getImportedEventIds = (eventIds) => new Promise((resolve, reject) => {
    try {
        if (eventIds.length === 0) {
            resolve([])
            return
        }
        let ids = eventIds.map(String)
        let rows = db.prepare(`SELECT id FROM Event WHERE id IN ${formatArray(ids)}`).all(...ids)
        resolve(rows.map((r) => r.id))
    } catch (err) {
        console.error(err)
        reject(err)
    }
});

exports.getTournament = (slug) => new Promise((resolve, reject) => {
    try {
        let tournament = db.prepare(`SELECT * FROM Tournament WHERE slug = ?`)
            .get(slug)
        resolve(tournament)
    } catch (err) {
        console.error(err)
        reject(err)
    }
});

exports.getMatchesByTournament = (slug) => new Promise((resolve, reject) => {
    try {
        let matches = db.prepare(`SELECT * FROM Match WHERE tournamentSlug = ?`)
            .all(slug)
        resolve(matches)
    } catch (err) {
        console.error(err)
        resolve(err)
    }
});

const MATCHES_JOINED_SELECT = `SELECT Match.matchId AS id,
            Match.tournamentSlug AS tournamentSlug,
            Match.eventId AS eventId,
            Event.name AS eventName,
            Match.phase AS phase,
            Match.round AS round,
            Match.p1Slug AS p1Slug,
            p1.name AS p1Name,
            Match.p2Slug AS p2Slug,
            p2.name AS p2Name,
            Match.winner AS winner,
            Match.ignore AS ignore
            FROM Match
            LEFT JOIN Event ON Match.eventId = Event.id
            LEFT JOIN Player AS p1 ON Match.p1Slug = p1.slug
            LEFT JOIN Player AS p2 ON Match.p2Slug = p2.slug`

exports.getMatchesByEventJoined = (eventId) => new Promise((resolve, reject) => {
    try {
        let matches = db.prepare(`${MATCHES_JOINED_SELECT} WHERE Match.eventId = ?`).all(String(eventId))
        resolve(matches)
    } catch (err) {
        console.error(err)
        resolve(err)
    }
});

exports.getMatchesByTournamentJoined = (slug) => new Promise((resolve, reject) => {
    try {
        let matches = db.prepare(`${MATCHES_JOINED_SELECT} WHERE Match.tournamentSlug = ?`)
            .all(slug)
        resolve(matches)
    } catch (err) {
        console.error(err)
        resolve(err)
    }
});

exports.getPlacingsByTournament = (slug) => new Promise((resolve, reject) => {
    try {
        let placings = db.prepare(`SELECT * FROM TournamentPlacing WHERE tournamentSlug = ?`)
            .all(slug)
        resolve(placings)
    } catch (err) {
        console.error(err)
        resolve(err)
    }
});

/*
    COMPLEX QUERIES
*/
exports.exportH2H = (startDate, endDate, yBound = 0, xBound = 0) => new Promise((resolve, reject) => {
    var startTime = Date.now()
    let csvContent = ",";
    fs.mkdir(path.join(global.rootPath, this.CSVDIRECTORY), { recursive: true }).then(() => {
        //we only care about Rating > 0 as these are players with sets
        let players = db.prepare(`SELECT * FROM Player WHERE rating > 0 ORDER BY rating`).all()
        //Identifier rows
        let xPlayers = xBound > 0 ? players.slice(0, xBound) : players
        for (let player of xPlayers) {
            csvContent += `,${player.slug}`;
        }
        csvContent += "\r\n,"
        for (let player of players) {
            csvContent += `,${player.name.replaceAll(",", "")}`;
        }
        csvContent += "\r\n"
        //Player rows
        let yPlayers = yBound > 0 ? players.slice(0, yBound) : players
        for (let player of yPlayers) {
            csvContent += `${player.slug},${player.name.replaceAll(",", "")}`
            for (let opponent of xPlayers) {
                let score = getScore(player, opponent, startDate, endDate)
                csvContent += `,${score}`
            }
            csvContent += "\r\n"
        }
        const date = new Date().toISOString().split('.')[0].replaceAll(":", "-")

        fs.writeFile(path.join(global.rootPath, this.CSVDIRECTORY, `${date}-${global.config.database}.csv`), csvContent)
            .then(() => {
                logging.output("Finished H2H output!")
                var endTime = Date.now()
                logging.log(`Export H2H took ${Math.round((endTime - startTime) / 100) / 10} seconds`)
                resolve(`${date}-${global.config.database}.csv`)
            })
            .catch(e => {
                logging.outputError(e)
            })
    })
        .catch(err => {
            console.error(err)
        })
})

function getScore(player, opponent, startDate = 0, endDate = Number.MAX_SAFE_INTEGER) {
    if (player.slug === opponent.slug) {
        return ("-")
    }
    let p1Score = 0
    let p2Score = 0
    let matches = db.prepare(`SELECT * FROM Match WHERE ((p1Slug = ? AND p2Slug = ?) OR (p1Slug = ? AND p2Slug = ?)) AND ignore = ? AND (date BETWEEN ? AND ?)`)
        .all(
            player.slug,
            opponent.slug,
            opponent.slug,
            player.slug,
            0,
            startDate,
            endDate
        )
    for (let match of matches) {
        if ((match.p1Slug === player.slug && match.winner === 1) || (match.p2Slug === player.slug && match.winner === 2)) {
            p1Score++
        } else if ((match.p1Slug === opponent.slug && match.winner === 1) || (match.p2Slug === opponent.slug && match.winner === 2)) {
            p2Score++
        }
    }
    return (`${p1Score} - ${p2Score}`)
}



/*
    SPECIFICS
*/
exports.attendedAtLeastOnce = async (events) => {
    for (let event of events) {
        let placing = await this.getPlacingsByTournament(event)
        if (placing.length > 0) {
            return (true)
        }
    }
    return (false)
}