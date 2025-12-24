const fs = require("fs/promises");
const logging = require("./logging.js")

const configPath = './config.json';
const FORMAT = "utf8";

exports.read = () => new Promise((resolve, reject) => {
    fs.readFile(configPath)
        .then((f) => {
            global.config = JSON.parse(f);
            resolve()
        })
        .catch((e) => {
            logging.error("Error reading config - " + e)
            reject()
        })
})

exports.write = (data) => new Promise((resolve, reject) => {
    fs.writeFile(configPath, JSON.stringify(data), FORMAT)
        .then((f) => {
            global.config = data;
            resolve()
        })
        .catch((e) => {
            logging.error(`Error writing config - ${e}`)
            reject()
        })
}) 