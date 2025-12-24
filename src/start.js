const { app, BrowserWindow, ipcMain, session } = require('electron')

const path = require("path")

const utils = require("./utils.js");
const serverConfig = require("./config.js");
const database = require("./database.js");
const startgg = require("./startgg.js");
const logging = require("./logging.js");
const { Worker } = require('worker_threads');

const ELECTRONPATH = "html/"

global.events = {}

const createMainWindow = () => {
    const win = new BrowserWindow({
        width: 1280,
        height: 720,
        webPreferences: {
            preload: path.join(process.cwd(), "src", "preload.js"),
            nodeIntegrationInWorker: true
        },
        fullscreenable: false,
        resizable: false,
        backgroundColor: "#121212"
    })
    win.loadFile(ELECTRONPATH + 'index.html')
    win.webContents.openDevTools()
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

ipcMain.handle('tournamentProgress', async (invokeEvent, id) => {
    return global.events[id] || {}
})

ipcMain.handle('loadTournamentSets', async (invokeEvent, slug) => {
    try {
        logging.log("Loading sets for " + slug)
        const sets = await database.getMatchesByTournamentJoined(slug)
        logging.log("Sets obtained for " + slug)
        console.log(sets.length)
        return sets
    } catch (e) {
        console.error(e)
        return {}
    }
})

ipcMain.handle('deleteTournament', async (invokeEvent, slug) => {
    try {
        await database.deleteTournament(slug)
        return { error: false }
    } catch (e) {
        return { error: true }
    }
})

//Workers

ipcMain.handle('addTournament', async (invokeEvent, id) => {
    return new Promise((resolve, reject) => {
        const worker = new Worker('./src/dbAddTournament.js', {
            workerData: {
                id: id,
                config: global.config
            },
        });
        worker.on('message', (message) => {
            if (message.error) {
                logging.error(`Error adding tournament!`)
                global.events[id] = {}
                resolve(message)
            } else if (message.completed) {
                logging.log(`Added tournament!`)
                global.events[id] = {}
                resolve(message)
            } else {
                global.events[id] = message
            }
        });
        worker.on('error', (e) => {
            console.error(e)
            global.events[id] = {}
            reject({ code: -1 })
        });
        worker.on('exit', (code) => {
            if (code !== 0)
                reject({ code: code });
            logging.log("addTournament worker exited")
        });
    });
})

ipcMain.handle('exportH2H', async (invokeEvent, startDate, endDate) => {
    return new Promise((resolve, reject) => {
        const worker = new Worker('./src/dbExportH2H.js', {
            workerData: {
                startDate: startDate,
                endDate: endDate,
                config: global.config
            },
        });
        worker.on('message', (message) => {
            if (message.error) {
                logging.error(`Error exporting H2H data`)
                resolve(message)
            } else if (message.completed) {
                logging.log(`Exported H2H to ${message.path}`)
                resolve(message)
            }
        });
        worker.on('error', (e) => {
            console.error(e)
            reject({ code: -1 })
        });
        worker.on('exit', (code) => {
            if (code !== 0)
                reject({ code: code });
            logging.log("exportH2H worker exited")
        });
    });
})

ipcMain.handle('getConfig', async (invokeEvent) => {
    return global.config
})

ipcMain.handle('updateConfig', async (invokeEvent, data) => {
    let oldDb = global.config.database
    try {
        await serverConfig.write(data)
        logging.log("Updated config")
        if (oldDb !== data.database) {
            await database.initDB(global.config.database)
            logging.log(`Initialised new DB`)
            return { error: false }
        } else {
            logging.log(`No new DB`)
            return { error: false }
        }
    } catch (e) {
        logging.log(`Error updating config - ${e}`)
        return { error: true }
    }
})

serverConfig.read()
    .then(() => {
        database.initDB(global.config.database)
            .then(() => {
                app.whenReady().then(() => {
                    createMainWindow()
                })
                //start()
            }).catch((e) => {
                console.error(e)
                console.error("Error accessing .db file. Please ensure the folder has read/write permissions.")
                process.exit()
            })
    })
    .catch((e) => {
        console.error("Error reading config. Please ensure config.json exists.")
        process.exit()
    })