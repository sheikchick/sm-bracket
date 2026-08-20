const { parentPort, workerData } = require('worker_threads');
const path = require("path")

const { Glicko2 } = require('glicko2')

const startgg = require("./startgg.js");
const database = require("./database.js");
const logging = require("./logging.js");
const { kMaxLength } = require('buffer');

const IS_DEV = process.env.NODE_ENV === "development"

global.config = workerData.config
global.rootPath = IS_DEV ?
    path.join(__dirname, '..') :
    (process.platform == 'win32' ?
        process.env.PORTABLE_EXECUTABLE_DIR :
        path.dirname(process.env.APPIMAGE)
    );

logging.output("Calculate Glicko Worker started")
database.initDB(global.config.database).then(async () => {
    var startTime = Date.now()
    const info = setInterval(() => {
        parentPort.postMessage({
            error: false,
            completed: false
        })
    }, 500)
    const gRanking = new Glicko2({
        tau: 0.4,
        rating: 1500,
        rd: 200,
        vol: 0.06
    })
    var gPlayers = {}
    await database.resetPlayerRatings() //set all ratings to 0 as removed tournaments may have leftover players with stagnant glicko scores
    let tournaments = await database.getAllTournaments()
    let l = 0
    for (let tournament of tournaments) {
        let matches = await database.getMatchesByTournament(tournament.slug)
        let gMatches = []
        for (let match of matches) {
            if (!Object.hasOwn(gPlayers, match.p1Slug)) {
                gPlayers[match.p1Slug] = gRanking.makePlayer()
            }
            if (!Object.hasOwn(gPlayers, match.p2Slug)) {
                gPlayers[match.p2Slug] = gRanking.makePlayer()
            }
            gMatches.push([gPlayers[match.p1Slug], gPlayers[match.p2Slug], match.winner % 2])
        }
        gRanking.updateRatings(gMatches)
    }
    //let updateQueue = []
    let n = 0
    for (let [slug, gPlayer] of Object.entries(gPlayers)) {
        database.updatePlayerRating({
            slug: slug,
            rating: Math.floor(gPlayer.getRating() || 0)
        })
    }
    var endTime = Date.now()
    logging.log(`Glicko took ${Math.round((endTime - startTime) / 100) / 10} seconds`)
    clearTimeout(info)
    //await Promise.all(updateQueue)
    parentPort.postMessage({
        error: false,
        completed: true
    });
}).catch((e) => {
    parentPort.postMessage({
        error: true,
        completed: true
    });
    console.error(e)
})