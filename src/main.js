const { app, BrowserWindow, ipcMain, session } = require('electron')

const path = require("path")
require('dotenv').config();

const utils = require("./utils.js");
const serverConfig = require("./config.js");
const database = require("./database.js");
const startgg = require("./startgg.js");
const logging = require("./logging.js");
const { Worker } = require('worker_threads');

const IS_DEV = process.env.NODE_ENV === "development"

global.rootPath = IS_DEV ?
    path.join(__dirname, '..') :
    (process.platform == 'win32' ?
        process.env.PORTABLE_EXECUTABLE_DIR :
        path.dirname(process.env.APPIMAGE)
    );
global.events = {}

serverConfig.read()
    .then(() => {
        logging.log(global.rootPath)
        database.initDB(global.config.database)
            .then(() => {
                app.whenReady().then(() => {
                    createMainWindow()
                })
                //start()
            }).catch((e) => {
                logging.outputError(e)
                logging.outputError("Error accessing .db file. Please ensure the folder has read/write permissions.")
                process.exit()
            })
    })
    .catch((e) => {
        logging.outputError(e)
        logging.outputError("Error reading config. Please ensure config.json exists.")
        process.exit()
    })


const createMainWindow = () => {
    const win = new BrowserWindow({
        width: 1280,
        height: 720,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            nodeIntegrationInWorker: true
        },
        fullscreenable: false,
        resizable: false,
        backgroundColor: "#121212",
        autoHideMenuBar: true
    })
    win.loadFile(path.join(__dirname, "renderer", 'index.html'))
    //!IS_DEV && win.removeMenu()
}

/* IPC MAIN */

ipcMain.handle('getAllTournaments', async () => {
    try {
        const tournaments = await database.getAllTournaments()
        return tournaments
    } catch (e) {
        logging.outputError(e)
        return []
    }
})

ipcMain.handle('getAllPlayers', async () => {
    try {
        const tournaments = await database.getAllPlayers()
        return tournaments
    } catch (e) {
        logging.outputError(e)
        return []
    }
})

ipcMain.handle('getTournamentEvents', async (invokeEvent, slug) => {
    try {
        const events = await startgg.getTournamentEvents(utils.extractSlug(slug))
        return events
    } catch (e) {
        logging.outputError(e)
        return { error: e }
    }
})

ipcMain.handle('tournamentProgress', async (invokeEvent, id) => {
    return global.events[id] || {}
})

ipcMain.handle('loadTournamentSets', async (invokeEvent, slug) => {
    try {
        logging.output("Loading sets for " + slug)
        const sets = await database.getMatchesByTournamentJoined(slug)
        logging.output(sets.length + " sets obtained for " + slug)
        return sets
    } catch (e) {
        logging.outputError(e)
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

ipcMain.handle('mergePlayer', async (invokeEvent, mainSlug, mergedSlug) => {
    try {
        await database.mergePlayer(mainSlug, mergedSlug)
        return { error: false }
    } catch (e) {
        return { error: true }
    }
})

//Workers

ipcMain.handle('addTournament', async (invokeEvent, id) => {
    return new Promise((resolve, reject) => {
        // The worker's start.gg requests are sent through this thread's shared limiter (see startgg.js)
        const startggPort = startgg.createWorkerPort()
        const worker = new Worker(path.join(__dirname, "dbAddTournament.js"), {
            workerData: {
                id: id,
                config: global.config,
                startggPort: startggPort
            },
            transferList: [startggPort]
        });
        worker.on('message', (message) => {
            if (message.error) {
                logging.outputError(`Error adding tournament!`)
                global.events[id] = {}
                resolve(message)
            } else if (message.completed) {
                logging.output(`Added tournament!`)
                global.events[id] = {}
                resolve(message)
            } else {
                global.events[id] = message
            }
        });
        worker.on('error', (e) => {
            logging.outputError(e)
            global.events[id] = {}
            reject({ code: -1 })
        });
        worker.on('exit', (code) => {
            if (code !== 0)
                reject({ code: code });
            logging.output("addTournament worker exited")
        });
    });
})

ipcMain.handle('exportH2H', async (invokeEvent, startDate, endDate, yBound, xBound) => {
    return new Promise((resolve, reject) => {
        const worker = new Worker(path.join(__dirname, "dbExportH2H.js"), {
            workerData: {
                startDate: startDate / 1000 || 0,
                endDate: endDate / 1000 || Number.MAX_SAFE_INTEGER,
                yBound: yBound || 0,
                xBound: xBound || 0,
                config: global.config
            },
        });
        worker.on('message', (message) => {
            if (message.error) {
                logging.outputError(`Error exporting H2H data`)
                resolve(message)
            } else if (message.completed) {
                logging.output(`Exported H2H to ${message.path}`)
                resolve(message)
            }
        });
        worker.on('error', (e) => {
            logging.outputError(e)
            reject({ code: -1 })
        });
        worker.on('exit', (code) => {
            if (code !== 0)
                reject({ code: code });
            logging.output("exportH2H worker exited")
        });
    });
})

ipcMain.handle('calculateGlicko', async (invokeEvent) => {
    return new Promise((resolve, reject) => {        
        const worker = new Worker(path.join(__dirname, "dbCalculateGlicko.js"), {
            workerData: {
                config: global.config
            },
        });
        worker.on('message', (message) => {
            if (message.error) {
                logging.outputError(`Error calculating Glicko`)
                resolve(message)
            } else if (message.completed) {
                logging.output(`Glicko calculated`)
                resolve(message)
            }
        });
        worker.on('error', (e) => {
            logging.outputError(e)
            reject({ code: -1 })
        });
        worker.on('exit', (code) => {
            if (code !== 0)
                reject({ code: code });
            logging.output("calculateGlicko worker exited")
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
        logging.output("Updated config")
        if (oldDb !== data.database) {
            await database.initDB(global.config.database)
            logging.output(`Initialised new DB`)
            return { error: false }
        } else {
            logging.output(`No new DB`)
            return { error: false }
        }
    } catch (e) {
        logging.output(`Error updating config - ${e}`)
        return { error: true }
    }
})