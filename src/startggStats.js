const { argv } = require('node:process');
const fs = require('node:fs')

var slug;
var startDate;

let csvContent = `number,slug,opponent_name,win,player_score,opponent_score,event,round,timestamp\r\n`;
let n = 0;

let opponents = {};

const getSets = (playerSlug, date, pageNo, maxPageNo) => new Promise((resolve, reject) => {
    const submitController = new AbortController()
    const submitTimeout = setTimeout(() => {
        reject();
    }, 5000);
    setTimeout(() => {
    fetch('https://api.start.gg/gql/alpha', {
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
                            sets(perPage: 20, page: ${pageNo}) {
                                nodes {
                                    completedAt
                                    displayScore
                                    event {
                                        name
                                        isOnline
                                        rulesetId
                                        videogame {
                                            id
                                        }
                                        tournament {
                                            name
                                        }
                                    }
                                    fullRoundText
                                    winnerId
                                    slots {
                                        entrant {
                                            id
                                            participants {
                                                gamerTag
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
            },
        }),
        signal: submitController.signal,
    })
        .then((res) => res.json())
        .then((result) => {
            clearTimeout(submitTimeout)
            if (typeof result.errors !== "undefined") {
                logging.outputError(result.errors)
                reject(result.errors);
            } else {
                logging.output("Page Number: " + pageNo)
                let user = result.data.user

                for (let set of user.player.sets.nodes) {
                    //check is not DQ
                    if (set?.displayScore && set?.displayScore === "DQ") {
                        continue
                    }
                    //check is offline
                    if (set.event.isOnline) {
                        continue
                    }
                    //check is melee
                    if (set.event.videogame.id !== 1) {
                        continue
                    }
                    //check is singles
                    if (![2, 138, 169].includes(set.event.rulesetId)) {
                        if(!set.event.name.includes("Singles")) {
                            continue
                        }
                    }
                    //check if within period
                    if (date > set.completedAt) {
                        resolve()
                        return;
                    }
                    n += 1;
                    let player = set.slots.find((element) => {
                        return element.entrant.participants[0]?.user?.discriminator === slug
                    })
                    let opponent = set.slots.find((element) => {
                        return element.entrant.participants[0]?.user?.discriminator !== slug
                    })
                    opponent = opponent.entrant.participants[0] || ""

                    let match = [0, 0, 0, 0]
                    if (set.displayScore && set.displayScore != "DQ") {
                        const scoreRegex = /^(.*)\s(\d+|W|L)\s-\s(.*)\s(\d+|W|L)$/i;
                        match = set.displayScore.match(scoreRegex);
                    }

                    let p1Score = -1;
                    let p2Score = -1;
                    if(set.winnerId === player.entrant.id) {
                        p1Score = Math.max(match[2], match[4]) || 0
                        p2Score = Math.min(match[2], match[4]) || 0
                    } else {
                        p2Score = Math.max(match[2], match[4]) || 0
                        p1Score = Math.min(match[2], match[4]) || 0
                    }
                    
                    let completedDate = new Date(set.completedAt*1000)
                    if(opponent.hasOwnProperty(opponent?.user?.discriminator)) {
                        opponents[opponent.user.discriminator].sets.push({
                                "p1Score": p1Score,
                                "p2Score": p2Score,
                                "winner": set.winnerId === player.entrant.id
                        })
                    } else {
                        opponents[`${n}`] = {
                            "name": opponent.gamerTag,
                            "sets": [{
                                "p1Score": p1Score,
                                "p2Score": p2Score,
                                "winner": set.winnerId === player.entrant.id
                            }]
                        }
                    }
                    
                    csvContent += `${n},${opponent?.user?.discriminator || n},${opponent.gamerTag || ""},${set.winnerId === player.entrant.id},${p1Score},${p2Score},${set.event.tournament.name},${set.fullRoundText},${completedDate.toISOString().split("T")[0]}`
                    csvContent += `\r\n`
                }
                if(pageNo === maxPageNo) {
                    resolve(user.player.gamerTag)
                } else {
                    getSets(playerSlug, date, pageNo+=1, maxPageNo).then(() => {
                        let usern = user.player.gamerTag.replace(/[^a-zA-Z0-9]/gi, '_').toLowerCase();
                        resolve(usern)
                    })
                }
            }
        })
        .catch((e) => {
            logging.outputError(e)
        })
    }, 500)//to avoid timeouts on large sets
});
/* 
002 = FD
138 = PS
169 = PS Bo5 ban
*/
if (require.main === module) {
    if (argv.length < 4) {
        logging.output("USAGE: node main.js <slug> <start-date>")
        logging.output("Where dates are in the form YYYY-MM-DD")
        process.exit(0)
    }

    slug = argv[2]
    startDate = new Date(argv[3])

    getSets(slug, startDate.getTime() / 1000, 1, 100)
        .then((gamerTag) => {
            fs.writeFile(`${gamerTag}-${slug}.csv`, csvContent, err => {
                if (err) {
                    logging.outputError(err)
                } else {
                    for(let [key, opponent] of Object.entries(opponents)) {
                        let w = 0;
                        let l = 0;
                        for(let set of opponent.sets) {
                            set.winner ? w++ : l++
                        }
                    }
                    logging.output("Done")
                }
            })
        })
        .catch((e) => {
            logging.outputError(e)
        })
}