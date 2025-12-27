const fs = require("fs/promises");
const logging = require("./logging.js")
const path = require("path")

const FORMAT = "utf8";

exports.read = () => new Promise((resolve, reject) => {
    let configPath = path.join(global.rootPath, "config.json")
    fs.readFile(configPath)
        .then((f) => {
            global.config = JSON.parse(f);
            logging.output(`Config read - ${configPath}`)
            resolve()
        })
        .catch((e) => {
            logging.output(e)
            logging.outputError("Error reading config - " + e)
            reject()
        })
})

exports.write = (data) => new Promise((resolve, reject) => {
        let configPath = path.join(global.rootPath, "config.json")
    fs.writeFile(path.join(global.rootPath, "config.json"), JSON.stringify(data), FORMAT)
        .then((f) => {
            global.config = data;
            logging.output(`Config wrote - ${configPath}`)
            resolve()
        })
        .catch((e) => {
            logging.outputError(`Error writing config - ${e}`)
            reject()
        })
}) 