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
                phase TEXT,
                round TEXT,
                p1Slug CHAR(8),
                p2Slug CHAR(8),
                winner INTEGER,
                date INTEGER,
                ignore BOOLEAN,
                FOREIGN KEY (tournamentSlug) REFERENCES Tournament(slug),
                FOREIGN KEY (p1Slug) REFERENCES Player(slug),
                FOREIGN KEY (p1Slug) REFERENCES Player(slug)
            )`).run()
        db.prepare(`
            CREATE TABLE if NOT EXISTS TournamentPlacing (
                playerSlug CHAR(8),
                tournamentSlug TEXT,
                placement INTEGER,
                PRIMARY KEY (playerSlug, tournamentSlug),
                FOREIGN KEY (playerSlug) REFERENCES Player(slug),
                FOREIGN KEY (tournamentSlug) REFERENCES Tournament(slug)
            );`).run()
        logging.output(`${name}.db initialized`)
        resolve()
    } catch (err) {
        logging.output(`${name}.db failed to initialize`)
        reject()
    }
});

/*
    ADD VALUES
*/

exports.addTournament = (tournament) => new Promise((resolve, reject) => {
    try {
        db.prepare(`INSERT INTO Tournament(slug, name, date, attendees) VALUES (?,?,?,?)`)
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
        db.prepare(`INSERT INTO Match(matchId, tournamentSlug, phase, round, p1Slug, p2Slug, winner, date, ignore) VALUES (?,?,?,?,?,?,?,?,?)`)
            .run(
                match.matchId,
                match.tournamentSlug,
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
        db.prepare(`REPLACE INTO TournamentPlacing(playerSlug, tournamentSlug, placement) VALUES (?,?,?)`)
            .run(
                placing.playerSlug,
                placing.tournamentSlug,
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
        db.prepare(`DELETE FROM TournamentPlacing WHERE tournamentSlug = ?`).run(tournamentSlug)
        db.prepare(`DELETE FROM Match WHERE tournamentSlug = ?`).run(tournamentSlug)
        db.prepare(`DELETE FROM Tournament WHERE slug = ?`).run(tournamentSlug)
        resolve()
    } catch (err) {
        console.error(err)
        reject(err)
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

exports.getMatchesByTournamentJoined = (slug) => new Promise((resolve, reject) => {
    try {
        let matches = db.prepare(
            `SELECT Match.matchId AS id,
            Match.tournamentSlug AS tournamentSlug,
            Match.phase AS phase,
            Match.round AS round,
            Match.p1Slug AS p1Slug,
            p1.name AS p1Name,
            Match.p2Slug AS p2Slug,
            p2.name AS p2Name,
            Match.winner AS winner,
            Match.ignore AS ignore
            FROM Match
            LEFT JOIN Player AS p1 ON Match.p1Slug = p1.slug
            LEFT JOIN Player AS p2 ON Match.p2Slug = p2.slug
            WHERE Match.tournamentSlug = ?`)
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