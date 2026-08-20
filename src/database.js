const sqlite3 = require('sqlite3').verbose();
const fs = require("node:fs/promises");
const path = require('path');

const logging = require("./logging.js");
const { start } = require('repl');

var db;

exports.CSVDIRECTORY = "csv/";
exports.DBDIRECTORY = "data/";

exports.debug = () => {
    db.all(`SELECT * FROM Player `, (err, res) => {
        for (let player of res) {
            db.all(`SELECT * FROM Match WHERE P1Slug = ? OR P2Slug = ?`, [player.Slug, player.Slug], (err, res) => {
                logging.output(`[${player.Slug}] ${player.Name} - ${res.length}`)
            })
        }
    })

}

exports.initDB = (name) => new Promise((resolve, reject) => {
    dbName = name

    db = new sqlite3.Database(path.join(global.rootPath, this.DBDIRECTORY, `${name}.db`));

    db.serialize(() => {
        db.run(`
        CREATE TABLE if NOT EXISTS Player (
            Slug CHAR(8) PRIMARY KEY,
            Name TEXT,
            Country TEXT,
            Character INTEGER,
            Rating INTEGER,
            Ignore BOOLEAN
        )`, (e) => { e && reject(e) })
        db.run(`
        CREATE TABLE if NOT EXISTS NameAlias (
            Slug CHAR(8),
            Name TEXT,
            PRIMARY KEY (Slug, Name),
            FOREIGN KEY (Slug) REFERENCES Player(Slug)
        )`, (e) => { e && reject(e) })
        db.run(`
        CREATE TABLE if NOT EXISTS SlugAlias (
            MappedSlug CHAR(8) PRIMARY KEY,
            MainSlug CHAR(8) NOT NULL,
            FOREIGN KEY (MainSlug) REFERENCES Player(Slug)
        )`, (e) => { e && reject(e) })
        db.run(`CREATE TABLE if NOT EXISTS Match (
            MatchID TEXT PRIMARY KEY,
            TournamentSlug TEXT,
            Phase TEXT,
            Round TEXT,
            P1Slug CHAR(8),
            P2Slug CHAR(8),
            Winner INTEGER,
            Date INTEGER,
            Ignore BOOLEAN,
            FOREIGN KEY (TournamentSlug) REFERENCES Tournament(Slug),
            FOREIGN KEY (P1Slug) REFERENCES Player(Slug),
            FOREIGN KEY (P1Slug) REFERENCES Player(Slug)
        )`, (e) => { e && reject(e) })
        db.run(`
        CREATE TABLE if NOT EXISTS Tournament (
            Slug TEXT PRIMARY KEY,
            Name TEXT,
            Date TEXT,
            Attendees INTEGER
        )`, (e) => { e && reject(e) })
        db.run(`
        CREATE TABLE if NOT EXISTS TournamentPlacing (
            PlayerSlug CHAR(8),
            TournamentSlug TEXT,
            Placement INTEGER,
            PRIMARY KEY (PlayerSlug, TournamentSlug),
            FOREIGN KEY (PlayerSlug) REFERENCES Player(Slug),
            FOREIGN KEY (TournamentSlug) REFERENCES Tournament(Slug)
        );`, (e) => {
            if (e) {
                reject(e)
            } else {
                logging.output(`${name}.db initialized`)
                resolve();
            }
        })
    })
});

/*
    ADD VALUES
*/

exports.addTournament = (tournament) => new Promise((resolve, reject) => {
    db.run(
        `INSERT INTO Tournament(Slug, Name, Date, Attendees) VALUES (?,?,?,?)`,
        [
            tournament.slug,
            tournament.name,
            tournament.date,
            tournament.attendees
        ],
        (err) => {
            if (!err) {
                resolve()
            } else {
                resolve(err)
            }
        }
    )
})

exports.addPlayer = (player) => new Promise((resolve, reject) => {
    db.run(
        `INSERT INTO Player(Slug, Name, Country, Character, Rating, Ignore) VALUES (?,?,?,?,?,?)`,
        [
            player.slug || "00000000",
            player.slug ? player.name : "",
            player.country || null,
            player.character || 0,
            player.rating || 0,
            player.ignore || false
        ],
        (err) => {
            if (!err) {
                addNameAlias(player);
                resolve()
            } else {
                resolve(err)
            }
        }
    )
})

exports.updatePlayer = (player) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM Player WHERE Slug = ?`,
        player.slug,
        (err, res) => {
            let updated = 0
            let updatedPlayer = player;
            if (res.length > 0) {
                updated = 1
                updatedPlayer = {
                    slug: res[0].Slug,
                    name: player.name || res[0].Name,
                    country: player.country || res[0].Country,
                    character: player.character || res[0].Character,
                    rating: player.rating || res[0].Rating,
                    ignore: player.ignore || res[0].Color
                }
            }
            addNameAlias(player);
            db.run(
                `REPLACE INTO Player(Slug, Name, Country, Character, Rating, Ignore) VALUES (?,?,?,?,?,?)`,
                [
                    updatedPlayer.slug,
                    updatedPlayer.name,
                    updatedPlayer.country,
                    updatedPlayer.character,
                    updatedPlayer.rating,
                    updatedPlayer.ignore
                ], (err) => {
                    if (!err) {
                        resolve()
                    } else {
                        resolve(err)
                    }
                }
            )
        })
});

//Faster query for simply updating ratings
exports.updatePlayerRating = (player) => new Promise((resolve, reject) => {
    db.run(`UPDATE Player SET Rating = ? WHERE Slug = ?`,
        [
            player.rating,
            player.slug
        ], (err) => {
            if (!err) {
                resolve()
            } else {
                resolve(err)
            }
        }
    )
});

const addNameAlias = (player) => {
    db.run(
        `INSERT INTO NameAlias(Slug, Name) VALUES (?,?)`,
        [
            player.slug,
            player.name
        ],
        (err) => {
        }
    )
}

exports.getSlugAlias = (slug) => {
    db.get(`SELECT * FROM SlugAlias WHERE MappedSlug = ?`,
        slug,
        (err) => {
            if (err) {
                resolve(slug)
            } else {
                resolve(res.MainSlug || slug);
            }
        });
}

//TODO: setSlugAlias

exports.addMatch = (match, callback) => new Promise((resolve, reject) => {
    db.run(
        `INSERT INTO Match(MatchID, TournamentSlug, Phase, Round, P1Slug, P2Slug, Winner, Date, Ignore) VALUES (?,?,?,?,?,?,?,?,?)`,
        [
            match.matchID,
            match.tournamentSlug,
            match.phase,
            match.round,
            match.p1slug,
            match.p2slug,
            match.winner,
            match.date,
            match.ignore || false
        ],
        (err) => {
            callback()
            if (!err) {
                resolve()
            } else {
                if (err.errno !== 19) {
                    logging.outputError(err)
                }
                resolve(err)
            }
        }
    )
})

exports.addPlacing = (placing, callback) => new Promise((resolve, reject) => {
    db.run(
        `REPLACE INTO TournamentPlacing(PlayerSlug, TournamentSlug, Placement) VALUES (?,?,?)`,
        [
            placing.playerSlug,
            placing.tournamentSlug,
            placing.placement,
        ],
        (err) => {
            if (!err) {
                callback()
                resolve()
            } else {
                if (err.errno !== 19) {
                    logging.outputError(err)
                }
                callback()
                resolve(err)
            }
        }
    )
})

/*
    DELETE VALUES
*/

exports.deleteTournament = (tournamentSlug) => new Promise((resolve, reject) => {
    //This is silly but db.serialize() kinda sucks
    db.run(`DELETE FROM TournamentPlacing WHERE TournamentSlug = ?`,
        tournamentSlug,
        function (e) {
            if (e) {
                reject(e)
            } else {
                db.run(`DELETE FROM Match WHERE TournamentSlug = ?`,
                    tournamentSlug,
                    function (e) {
                        if (e) {
                            reject(e)
                        } else {
                            db.run(`DELETE FROM Tournament WHERE Slug = ?`,
                                tournamentSlug,
                                function (e) {
                                    if (e) {
                                        reject(e)
                                    } else {
                                        resolve()
                                    }
                                }
                            )
                        }
                    }
                )
            }
        }
    )
})

exports.resetPlayerRatings = () => new Promise((resolve, reject) => {
    db.all(`UPDATE Player SET Rating = 0`,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

/*
    GET VALUES
*/

exports.getAllPlayers = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM Player ORDER BY Name`,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getPlayer = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM Player WHERE Slug = ?`,
        slug,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getPlayerMatches = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM Player WHERE Slug = ?`,
        slug,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getPlacingsByPlayer = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM TournamentPlacing WHERE PlayerSlug = ?`,
        slug,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getPlayerAttendedTournaments = (playerSlug, tournaments) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM TournamentPlacing WHERE TournamentSlug in ${formatArray(tournaments)} AND PlayerSlug = ?`,
        [...tournaments, playerSlug],
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

function formatArray(array) {
    return `(?${",?".repeat(array.length - 1)})`
}

exports.getPlayerNameAliases = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM NameAlias WHERE PlayerSlug = ?`,
        slug,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getAllTournaments = () => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM Tournament ORDER BY Date`,
        [],
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getTournament = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM Tournament WHERE Slug = ?`,
        slug,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getMatchesByTournament = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM Match WHERE TournamentSlug = ?`,
        slug,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getMatchesByTournamentJoined = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT Match.MatchID AS ID,
            Match.TournamentSlug AS TournamentSlug,
            Match.Phase AS Phase,
            Match.Round AS Round,
            Match.P1Slug AS P1Slug,
            P1.Name AS P1Name,
            Match.P2Slug AS P2Slug,
            P2.Name AS P2Name,
            Match.Winner AS Winner,
            Match.Ignore AS Ignore
            FROM Match
            LEFT JOIN Player AS P1 ON Match.P1Slug = P1.Slug
            LEFT JOIN Player AS P2 ON Match.P2Slug = P2.Slug
            WHERE Match.TournamentSlug = ?`,
        slug,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

exports.getPlacingsByTournament = (slug) => new Promise((resolve, reject) => {
    db.all(`SELECT * FROM TournamentPlacing WHERE TournamentSlug = ?`,
        slug,
        (err, res) => {
            if (err) {
                reject(err)
            } else {
                resolve(res);
            }
        });
});

/*
    COMPLEX QUERIES
*/
exports.exportH2H = (startDate, endDate) => new Promise((resolve, reject) => {
    let csvContent = ",";
    let n1 = 0
    let n2 = 0
    fs.mkdir(path.join(global.rootPath, this.CSVDIRECTORY), { recursive: true }).then(() => {
        //we only care about Rating > 0 as these are players with sets
        db.all(`SELECT * FROM Player WHERE Rating > 0 `, async (err, players) => {
            players.sort((a, b) => {
                return b.Rating - a.Rating
            })
            //Identifier rows
            n1 = players.length
            for (let player of players) {
                csvContent += `,${player.Slug}`;
            }
            csvContent += "\r\n,"
            for (let player of players) {
                csvContent += `,${player.Name.replaceAll(",", "")}`;
            }
            csvContent += "\r\n"
            //Player rows
            for (let player of players) {
                csvContent += `${player.Slug},${player.Name.replaceAll(",", "")}`
                for (let opponent of players) {
                    let score = await getScore(player, opponent, startDate, endDate)
                    csvContent += `,${score}`
                }
                csvContent += "\r\n"
                //console.log(`${++n2}/${n1}`)
            }
            const date = new Date().toISOString().split('.')[0].replaceAll(":", "-")

            fs.writeFile(path.join(global.rootPath, this.CSVDIRECTORY, `${date}-${global.config.database}.csv`), csvContent)
                .then(() => {
                    logging.output("Finished H2H output!")
                    resolve(`${date}-${global.config.database}.csv`)
                })
                .catch(e => {
                    logging.outputError(e)
                })
        })
    })
        .catch(e => {
            logging.outputError(e)
        })
})

const getScore = (player, opponent, startDate = 0, endDate = Number.MAX_SAFE_INTEGER) => new Promise((resolve, reject) => {
    if (player.Slug === opponent.Slug) {
        resolve("-")
    }
    let p1Score = 0
    let p2Score = 0
    db.all(`SELECT * FROM Match WHERE P1Slug = ? AND P2Slug = ? AND Ignore = ? AND Date BETWEEN ? AND ?`, [player.Slug, opponent.Slug, false, startDate, endDate], (err, p1Matches) => {
        for (let match of p1Matches) {
            if (match.Winner === 1) {
                p1Score++
            } else if (match.Winner === 2) {
                p2Score++
            }
        }
        db.all(`SELECT * FROM Match WHERE P1Slug = ? AND P2Slug = ? AND Ignore = ? AND Date BETWEEN ? AND ?`, [opponent.Slug, player.Slug, false, startDate, endDate], (err, matches) => {
            for (let match of matches) {
                if (match.Winner === 1) {
                    p2Score++
                } else if (match.Winner === 2) {
                    p1Score++
                }
            }
            resolve(`${p1Score} - ${p2Score}`)
        })
    })
})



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