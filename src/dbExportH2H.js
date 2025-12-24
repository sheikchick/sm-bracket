const { parentPort, workerData } = require('worker_threads');

const startgg = require("./startgg.js");
const database = require("./database.js");
const logging = require("./logging.js")

global.config = workerData.config

logging.log("Export H2H Worker started")
database.initDB(global.config.database).then(async () => {
    var resp = await database.exportH2H(workerData.startDate, workerData.endDate);
    parentPort.postMessage({
        error: false,
        completed: true,
        path: resp
    });
    logging.log("Export H2H Worker ended")
}).catch((e) => {
    parentPort.postMessage({
        error: true,
        completed: true
    });
    console.log(e)
    logging.error("Error when exporting H2H")
})