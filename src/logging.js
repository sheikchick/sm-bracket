const fs = require("fs/promises");
const path = require('path');

exports.log = function (str, tag) {
    console.log(`[${currentTime()}] ${tag ? tag.toUpperCase() : "INFO"}: ${str}`);
}

exports.info = function (str) {
    console.log(`[${currentTime()}] INFO: ${str}`);
}

exports.warn = function (str) {
    console.log(`[${currentTime()}] WARN: ${str}`);
}

exports.error = function (str) {
    console.error(`[${currentTime()}] ERROR: ${str}`);
}

exports.debugLog = function (str) {
    if (global.config && global.config.debug === "true") {
        logging.output(`[${currentTime()}] DEBUG: ${str}`);
    }
}

exports.output = function (str) {
    this.log(str)
    fs.appendFile(path.join(global.rootPath, "log.txt"), `[${currentTime()}] INFO: ${str}\r\n`)
}

exports.outputError = function (str) {
    this.error(str)
    fs.appendFile(path.join(global.rootPath, "log.txt"), `[${currentTime()}] ERROR: ${str}\r\n`)
}

exports.debug = function (str) {
    if (global.config && global.config.debug === "true") {
        e = new Error
        logging.output(`[${currentTime()}] DEBUG: ${str}`);
        logging.outputError(e.stack)  //to print the stack trace to get line numbers
    }
}

function currentTime() {
    var date = new Date();
    return `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}:${date.getSeconds().toString().padStart(2, "0")}.${date.getMilliseconds().toString().padStart(3, "0")}`;
}