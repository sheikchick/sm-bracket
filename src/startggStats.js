const { argv } = require('node:process');
const fs = require('node:fs')
const path = require('path');
const Bottleneck = require("bottleneck/es5");

const logging = require("./logging.js");
const { processList } = require("./players.js")

const startggLimiter = new Bottleneck({
    maxConcurrent: 1,
    minTime: 1000
})

//{ "Authorization": "Bearer bfec0e694a20eba9d5f061fab52ac31b" }

const STATEARRAY = "[3]"

var fullCsvContent = `number,slug,opponent_name,win,player_score,opponent_score,event,round,timestamp\r\n`;
var opponents = {};
var setCount = 0

const getSetsPageCount = (playerSlug, date) => new Promise((resolve, reject) => {
    startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
        method: 'POST',
        headers: {
            'Authorization': 'Bearer bfec0e694a20eba9d5f061fab52ac31b',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            query: `
				query Sets($playerSlug: String!) {
                    user(slug: $playerSlug) {
                        player {
                            gamerTag
                            id
                            sets(
                                perPage: 20,
                                page: 1
                                filters: {
                                    isEventOnline: ${false}
                                    hideEmpty: ${true}
                                    state: ${STATEARRAY}
                                    updatedAfter: ${date}
                                }
                            ) {	
                                pageInfo {
                                    total
                                    totalPages
                                }
                            }
                        }
                    }
				}
			`,
            variables: {
                "playerSlug": playerSlug
            }
        })
    }))
        .then((res) => res.json())
        .then((result) => {
            resolve(result)
        })
        .catch((e) => {
            console.error(e)
            reject(e)
        })
});

const getSets = (playerSlug, date, pageNo) => new Promise((resolve, reject) => {
    startggLimiter.schedule(() => fetch('https://api.start.gg/gql/alpha', {
        method: 'POST',
        headers: {
            'Authorization': 'Bearer bfec0e694a20eba9d5f061fab52ac31b',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            query: `
				query Sets($playerSlug: String!) {
                    user(slug: $playerSlug) {
                        player {
                            gamerTag
                            id
                            sets(
                                perPage: 20,
                                page: ${pageNo}
                                filters: {
                                    isEventOnline: ${false}
                                    hideEmpty: ${true}
                                    state: ${STATEARRAY}
                                    updatedAfter: ${date}
                                }
                            ) {	
                                pageInfo {
                                    total
                                    totalPages
                                }
                                nodes {
                                    startedAt
                                    completedAt
                                    displayScore
                                    event {
                                        name
                                        isOnline
                                        rulesetId
                                        numEntrants
                                        videogame {
                                            id
                                        }
                                        tournament {
                                            name
                                            slug
                                            endAt
                                        }
                                    }
                                    fullRoundText
                                    winnerId
                                    phaseGroup {
                                        bracketType
                                    }
                                    slots {
                                        entrant {
                                            id
                                            participants {
                                                id
                                                gamerTag
                                                player {
                                                    id
                                                }
                                                user {
                                                    discriminator
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
				}
			`,
            variables: {
                "playerSlug": playerSlug
            }
        })
    }))
        .then((res) => res.json())
        .then((result) => {
            if (typeof result.errors !== "undefined") {
                console.error(result.errors)
                reject(result.errors);
            } else {
                let user = result.data.user
                for (let set of user.player.sets.nodes) {
                    let tournamentDate = new Date(set.event.tournament.endAt * 1000)
                    let setDate = new Date(set.startedAt * 1000)
                    if (![0, 6].includes(tournamentDate.getDay())
                        && ![0, 6].includes(setDate.getDay())
                        && !set.event.tournament.name.startsWith("Front Runners")
                        && set.event.tournament.slug !== "four-quarters-presents-the-plunge-pool"
                        && set.event.tournament.slug !== "big-fish-100"
                        && set.event.tournament.slug !== "midlands-invitational-3-there-s-something-about-matt"
                        && set.event.tournament.slug !== "back-to-the-valleys")
                        continue
                    if (set.event.name.startsWith("Frenzy") && set.event.tournament.name.startsWith("Bristol"))
                        continue
                    else if ((set?.displayScore && set?.displayScore === "DQ")      //check is not DQ
                        || set.event.isOnline                                       //check is offline
                        || set.event.videogame.id !== 1                             //check is melee
                        || set.event.numEntrants < 16) {                            //check meets attendance requirements
                        continue
                    }
                    else if (set.phaseGroup?.bracketType === "MATCHMAKING"          //check its not ladder
                        || (![2, 138, 169].includes(set.event.rulesetId) && (set.event.rulesetId === null && set.event.name.includes("Doubles")))) {   //is melee singles or ruleset is blank & isnt Doubles
                        continue
                    }
                    else if (date > set.completedAt) {                              //check if within period
                        resolve()
                        return;
                    }
                    else {
                        if (set.event.tournament.name.startsWith("DYSTRIL")
                            || set.event.tournament.name.startsWith("The Roastery")
                            || set.event.tournament.name.startsWith("Brighton Stock")) { //misc for UK PR
                            continue
                        }
                        if (set.slots.find((element) => { return element.entrant?.participants?.length > 1 })) { //check if teams
                            continue
                        }
                        let player = set.slots.find((element) => {
                            return element.entrant?.participants[0]?.user?.discriminator === playerSlug
                        })
                        let opponent = set.slots.find((element) => {
                            return element.entrant?.participants[0]?.user?.discriminator !== playerSlug
                        })
                        if (opponent?.entrant === null) {
                            continue
                        }
                        opponent = opponent.entrant?.participants[0]
                        if (!player) {
                            continue;                                           //check if player not found in set
                        }

                        let match = [0, 0, 0, 0]
                        if (set.displayScore && set.displayScore != "DQ") {
                            const scoreRegex = /^(.*)\s(\d+|W|L)\s-\s(.*)\s(\d+|W|L)$/i;
                            match = set.displayScore.match(scoreRegex);
                        }

                        let p1Score = -1;
                        let p2Score = -1;
                        if (set.winnerId === player.entrant.id) {
                            p1Score = Math.max(match[2], match[4]) || 0
                            p2Score = Math.min(match[2], match[4]) || 0
                        } else {
                            p2Score = Math.max(match[2], match[4]) || 0
                            p1Score = Math.min(match[2], match[4]) || 0
                        }
                        if (p1Score === p2Score)
                            continue
                        setCount += 1;

                        let completedDate = new Date(set.completedAt * 1000)
                        if (opponent.hasOwnProperty("user") && opponent.user?.hasOwnProperty("discriminator")) {
                            if (opponents.hasOwnProperty(opponent.user.discriminator)) {
                                opponents[opponent.user.discriminator].sets.push({
                                    "p1Score": p1Score,
                                    "p2Score": p2Score,
                                    "winner": set.winnerId === player.entrant.id
                                })
                            } else {
                                opponents[opponent.user.discriminator] = {
                                    "name": opponent.gamerTag.replaceAll(",", ""),
                                    "id": opponent.player?.id || "",
                                    "sets": [{
                                        "p1Score": p1Score,
                                        "p2Score": p2Score,
                                        "winner": set.winnerId === player.entrant.id
                                    }]
                                }
                            }
                        } else {
                            opponents[`${setCount}`] = {
                                "name": opponent.gamerTag.replaceAll(",", ""),
                                "id": opponent.player?.id || "",
                                "sets": [{
                                    "p1Score": p1Score,
                                    "p2Score": p2Score,
                                    "winner": set.winnerId === player.entrant.id
                                }]
                            }
                        }

                        fullCsvContent += `${setCount},${opponent?.user?.discriminator || setCount},${opponent.gamerTag.replaceAll(",", "") || ""},${set.winnerId === player.entrant.id},${p1Score},${p2Score},${set.event.tournament.name},${set.fullRoundText},${completedDate.toISOString().split("T")[0]}`
                        fullCsvContent += `\r\n`
                    }
                }
                resolve()
            }
        })
        .catch((e) => {
            console.error(e)
        })
});

function getRecord(w, l) {
    if (w === l) {
        if (w === 0)
            return 0
        else
            return 3
    } else if (w > l) {
        if (l === 0)
            return 5
        else
            return 4
    } else {
        if (w === 0)
            return 1
        else
            return 2
    }
}

const getPlayerSets = async (playerSlug, date) => {
    let userObj = await getSetsPageCount(playerSlug, date)
    logging.log(`Player: ${userObj.data.user.player.gamerTag}`)
    const maxSetPages = Math.ceil(userObj.data.user.player.sets.pageInfo.total / 20);
    fullCsvContent = "";
    opponents = {};
    setCount = 0
    if (fs.existsSync(path.join(__dirname, "..", "stats", `${userObj.data.user.player.gamerTag.replaceAll(/[^A-Za-z0-9_-]/g, "")}-${playerSlug}`, "data.json"))) {
        opponents = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "stats", `${userObj.data.user.player.gamerTag.replaceAll(/[^A-Za-z0-9_-]/g, "")}-${playerSlug}`, "data.json")))
        logging.log("Using local data")
        logging.log(`Total sets: ${Object.keys(opponents).length}`)
    } else {
        fullCsvContent = `number,slug,opponent_name,win,player_score,opponent_score,event,round,timestamp\r\n`;
        logging.log(`Total pages: ${userObj.data.user.player.sets.pageInfo.totalPages}`)
        logging.log(`Total sets:  ${userObj.data.user.player.sets.pageInfo.total}`)
        for (let sPage = 1; sPage <= maxSetPages; sPage++) {
            await getSets(playerSlug, date, sPage)
            logging.log(`${sPage}/${maxSetPages}`)
        }
        logging.log(`Processed sets: ${setCount}/${userObj.data.user.player.sets.pageInfo.total}`)
    }
    try {
        fs.mkdir(path.join(__dirname, "..", "stats", `${userObj.data.user.player.gamerTag.replaceAll(/[^A-Za-z0-9_-]/g, "")}-${playerSlug}`), { recursive: true }, (err) => {
            if (err) {
                console.error(err)
            } else {
                fs.writeFileSync(path.join(__dirname, "..", "stats", `${userObj.data.user.player.gamerTag.replaceAll(/[^A-Za-z0-9_-]/g, "")}-${playerSlug}`, "data.json"), JSON.stringify(opponents))
                if(fullCsvContent != "")
                    fs.writeFileSync(path.join(__dirname, "..", "stats", `${userObj.data.user.player.gamerTag.replaceAll(/[^A-Za-z0-9_-]/g, "")}-${playerSlug}`, "full.csv"), fullCsvContent)
                let condensedCsvContent = `slug,opponent_name,wins,losses,record\r\n`;
                let wins = []
                let losses = []
                for (let [key, opponent] of Object.entries(opponents)) {
                    let w = 0;
                    let l = 0;
                    for (let set of opponent.sets) {
                        set.winner ? w++ : l++
                    }
                    let opponentRecord = getRecordEntry(opponent, key, w, l)
                    w > 0 && wins.push(opponentRecord)
                    l > 0 && losses.push(opponentRecord)
                    condensedCsvContent += `${key},${opponent.name.replaceAll(",", "")},${w},${l},${getRecord(w, l)}\r\n`
                }
                wins.sort(recordSort)
                losses.sort(recordSort)
                let winCsvContent = ``
                for (let win of wins) {
                    winCsvContent += printRecord(win)
                }
                fs.writeFileSync(path.join(__dirname, "..", "stats", `${userObj.data.user.player.gamerTag.replaceAll(/[^A-Za-z0-9_-]/g, "")}-${playerSlug}`, "wins.csv"), winCsvContent, { encoding: 'utf8' })
                let lossCsvContent = ``
                for (let loss of losses.reverse()) {
                    lossCsvContent += printRecord(loss)
                }
                fs.writeFileSync(path.join(__dirname, "..", "stats", `${userObj.data.user.player.gamerTag.replaceAll(/[^A-Za-z0-9_-]/g, "")}-${playerSlug}`, "losses.csv"), lossCsvContent, { encoding: 'utf8' })
                fs.writeFileSync(path.join(__dirname, "..", "stats", `${userObj.data.user.player.gamerTag.replaceAll(/[^A-Za-z0-9_-]/g, "")}-${playerSlug}`, "condensed.csv"), condensedCsvContent, { encoding: 'utf8' })
            }
        })
    }
    catch (e) {
        console.error(e)
    }
}

function recordSort(a, b) {
    if (a.priority < b.priority) {
        return -1
    } else if (a.priority > b.priority) {
        return 1
    } else {
        return a.rank - b.rank
    }
}

function printRecord(record) {
    let prefix = record.rank && !record.country.includes("Notable") ? `${record.country} #${record.rank}` : record.country
    return `[${prefix}] ${record.wins}-${record.losses} ${record.name},${record.priority}\r\n`
}

const getRecordEntry = (opponent, slug, w, l) => {
    let setRecord = getRecord(w, l)
    if (global.prList.hasOwnProperty(opponent.id)) {
        let prRecord = global.prList[opponent.id]
        return {
            "name": prRecord.name,
            "slug": slug,
            "priority": prRecord.priority,
            "country": prRecord.country,
            "rank": prRecord.rank,
            "wins": w,
            "losses": l,
            "record": setRecord
        }
    } else {
        return {
            "name": opponent.name.replaceAll(",", ""),
            "slug": slug,
            "priority": 5,
            "country": "Unranked",
            "rank": 0,
            "wins": w,
            "losses": l,
            "record": setRecord
        }
    }
}

const batch = async (date) => {
    let x = 0
    for (let playerSlug of processList) {
        console.log(playerSlug)
        await getPlayerSets(playerSlug, date)
        logging.log(`PROCESSED: ${++x}/${processList.length}`)
    }
}

/* 
002 = FD
138 = PS
169 = PS Bo5 ban
*/
if (require.main === module) {
    if (argv.length < 3) {
        console.log("USAGE: node startggStats.js <start-date> <slug>")
        console.log("       Where dates are in the form YYYY-MM-DD")
        process.exit(0)
    } else {
        global.prList = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "stats", "prdata.json")))
        let startDate = new Date(argv[2])
        let startDateGG = startDate.getTime() / 1000
        if (argv.length === 4) {
            getPlayerSets(argv[3], startDateGG).then(() => {
                console.log("Done!")
            })
        } else {
            batch(startDateGG).then(() => {
                console.log("Done!")
            })
        }
    }
}