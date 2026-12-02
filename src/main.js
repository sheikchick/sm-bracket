const { app, BrowserWindow, ipcMain, session, dialog } = require('electron')

const path = require("path")
const fs = require("fs/promises")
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
        const tournaments = await database.getAllTournamentsWithEvents()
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
        const tournament = await startgg.getTournamentEvents(utils.extractSlug(slug))
        // Mark the events already in the database, and the ones queued or running
        const imported = await database.getImportedEventIds((tournament?.events || []).map((e) => e.id))
        for (let event of tournament?.events || []) {
            event.supported = startgg.isSinglesEvent(event)
            event.imported = imported.includes(String(event.id))
            event.importing = Boolean(importJobs[event.id])
        }
        return tournament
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

ipcMain.handle('loadEventSets', async (invokeEvent, eventId) => {
    try {
        logging.output("Loading sets for event " + eventId)
        const sets = await database.getMatchesByEventJoined(eventId)
        logging.output(sets.length + " sets obtained for event " + eventId)
        return sets
    } catch (e) {
        logging.outputError(e)
        return {}
    }
})

ipcMain.handle('deleteEvent', async (invokeEvent, eventId) => {
    try {
        await database.deleteEvent(eventId)
        return { error: false }
    } catch (e) {
        return { error: true }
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

/* Tournament imports are queued and run one at a time. start.gg's rate limit caps
   the total speed anyway, so running imports in parallel only makes every import
   finish late, with more workers writing to the DB at once. While an event waits,
   global.events[id] is { queued: <position, from 1> }, which tournamentProgress
   returns to the renderer. */
const MAX_CONCURRENT_IMPORTS = 1
const importQueue = []      // jobs waiting: { id, resolve, reject }
const importJobs = {}       // event id -> promise, for every queued or running import
let runningImports = 0

const updateQueuePositions = () => {
    importQueue.forEach((job, i) => {
        global.events[job.id] = { queued: i + 1 }
    })
}

const runNextImports = () => {
    while (runningImports < MAX_CONCURRENT_IMPORTS && importQueue.length > 0) {
        const job = importQueue.shift()
        runningImports++
        global.events[job.id] = {}
        runImportWorker(job.id)
            .then(job.resolve, job.reject)
            .finally(() => {
                runningImports--
                delete importJobs[job.id]
                runNextImports()
            })
    }
    updateQueuePositions()
}

// Queues an event's import. Adding an event that is already queued or running returns
// the existing import. Resolves with the worker's last message ({ error, completed, reason }).
const queueImport = (id) => {
    id = String(id)
    if (!importJobs[id]) {
        importJobs[id] = new Promise((resolve, reject) => {
            importQueue.push({ id, resolve, reject })
        })
        logging.output(`Queued event ${id} for import (${importQueue.length} waiting, ${runningImports} running)`)
        runNextImports()
    }
    return importJobs[id]
}

ipcMain.handle('addTournament', (invokeEvent, id) => queueImport(id))

/* Bulk import: queues a list of event ids. Events already in the database are
   skipped, so running the same list again only imports what's missing. Progress is
   kept per batch in bulkImports[batchId] and read with bulkProgress. */
const bulkImports = {}
let nextBatchId = 1

ipcMain.handle('addEvents', async (invokeEvent, ids) => {
    const unique = [...new Set((ids || []).map(String))]
    const imported = await database.getImportedEventIds(unique)
    const toImport = unique.filter((id) => !imported.includes(id))
    const batchId = nextBatchId++
    const batch = { ids: toImport, skipped: imported.length, done: 0, failed: [] }
    bulkImports[batchId] = batch
    logging.output(`Bulk import ${batchId}: ${toImport.length} events queued, ${imported.length} already imported`)
    for (const id of toImport) {
        queueImport(id)
            .then((result) => {
                if (result?.error) {
                    batch.failed.push({ id, name: result.name, reason: result.reason || "Import failed" })
                }
            }, (e) => {
                batch.failed.push({ id, reason: `Import worker stopped (code ${e?.code})` })
            })
            .finally(() => {
                batch.done++
                if (batch.done === batch.ids.length) {
                    logging.output(`Bulk import ${batchId} finished: ${batch.done - batch.failed.length} added, ${batch.failed.length} failed`)
                }
            })
    }
    return { batchId, queued: toImport.length, skipped: imported.length }
})

// { total, done, skipped, failed: [{ id, name, reason }], current: { id, progress } or null }
ipcMain.handle('bulkProgress', (invokeEvent, batchId) => {
    const batch = bulkImports[batchId]
    if (!batch) {
        return null
    }
    // The batch's running import, if one is; the queue runs them in list order
    const currentId = batch.ids.find((id) => importJobs[id] && !global.events[id]?.queued)
    return {
        total: batch.ids.length,
        done: batch.done,
        skipped: batch.skipped,
        failed: batch.failed,
        current: currentId ? { id: currentId, progress: global.events[currentId] || {} } : null
    }
})

// Lets the user pick a .csv file and returns its text, or null if they cancel
ipcMain.handle('openCsv', async (invokeEvent) => {
    const window = BrowserWindow.fromWebContents(invokeEvent.sender)
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
        title: "Open event ids",
        filters: [{ name: "CSV files", extensions: ["csv", "txt"] }, { name: "All files", extensions: ["*"] }],
        properties: ["openFile"]
    })
    if (canceled || filePaths.length === 0) {
        return null
    }
    try {
        return await fs.readFile(filePaths[0], "utf8")
    } catch (e) {
        logging.outputError(`Error reading ${filePaths[0]} - ${e}`)
        return { error: String(e?.message || e) }
    }
})

const runImportWorker = (id) => {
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
                logging.outputError(message.reason ? `Did not add event ${id}: ${message.reason}` : `Error adding tournament!`)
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
            // Settles the promise if the worker exited without reporting completion,
            // so the import queue can't stall (no effect if already settled)
            global.events[id] = {}
            resolve({ error: true, completed: true })
            logging.output("addTournament worker exited")
        });
    });
}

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