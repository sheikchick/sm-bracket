const { app, BrowserWindow, ipcMain, session } = require('electron')

const path = require("path")

const utils = require("./utils.js");
const serverConfig = require("./config.js");
const database = require("./database.js");
const startgg = require("./startgg.js");
const logging = require("./logging.js");

const ELECTRONPATH = "html/"

const createMainWindow = () => {
    const win = new BrowserWindow({
        width: 1280,
        height: 720,
        webPreferences: {
            preload: path.join(process.cwd(), "src", "preload.js")
        },
        fullscreenable: false,
        resizable: false
    })
    win.loadFile(ELECTRONPATH + 'index.html')
}

/* IPC MAIN */

ipcMain.handle('getAllTournaments', async () => {
    try {
        const tournaments = await database.getAllTournaments()
        return tournaments
    } catch (e) {
        console.error(e)
        return []
    }
})

ipcMain.handle('getAllPlayers', async () => {
    try {
        const tournaments = await database.getAllPlayers()
        return tournaments
    } catch (e) {
        console.error(e)
        return []
    }
})

ipcMain.handle('getTournamentEvents', async (invokeEvent, slug) => {
    try {
        const events = await startgg.getTournamentEvents(utils.extractSlug(slug))
        return events
    } catch (e) {
        console.error(e)
        return {}
    }
})

ipcMain.handle('addTournament', async (invokeEvent, id) => {
    try {
        const events = await utils.addTournament(id)
        return events
    } catch (e) {
        console.error(e)
        return {}
    }
})

ipcMain.handle('loadTournamentSets', async (invokeEvent, slug) => {
    try {
        const sets = await database.getMatchesByTournamentJoined(slug)
        return sets
    } catch (e) {
        console.error(e)
        return {}
    }
})

serverConfig.read(() => {
    database.initDB("test").then(() => {
        app.whenReady().then(() => {
            createMainWindow()
        })
        //start()
    }).catch((e) => {
        console.error(e)
        process.exit()
    })
});

/* OBSOLETE */

function start() {
    console.log("\n------------------")
    console.log("[1] Add tournament")
    console.log("[2] Delete tournament")
    console.log("[3] Add multiple tournaments")
    console.log("[4] Export H2H")
    console.log("[0] Exit\n")
    try {
        switch (parseInt(response)) {
            case 1:
                utils.addTournament()
                break
            case 2:
                utils.removeTournmament()
                break
            case 3:
                utils.addMultipleTournaments()
                break;
            case 4:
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
}