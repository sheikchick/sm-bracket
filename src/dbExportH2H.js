const { parentPort, workerData } = require('worker_threads');
const path = require("path")

const startgg = require("./startgg.js");
const database = require("./database.js");
const logging = require("./logging.js")

const IS_DEV = process.env.NODE_ENV === "development"

global.config = workerData.config
global.rootPath = IS_DEV ?
    path.join(__dirname, '..') :
    (process.platform == 'win32' ?
        process.env.PORTABLE_EXECUTABLE_DIR :
        path.dirname(process.env.APPIMAGE)
    );

logging.output("Export H2H Worker started")
database.initDB(global.config.database).then(async () => {
    var resp = await database.exportH2H(workerData.startDate, workerData.endDate);
    parentPort.postMessage({
        error: false,
        completed: true,
        path: resp
    });
    logging.output("Export H2H Worker ended")
}).catch((e) => {
    parentPort.postMessage({
        error: true,
        completed: true
    });
    logging.output(e)
    logging.outputError("Error when exporting H2H")
})