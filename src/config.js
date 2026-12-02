const fs = require("fs/promises");
const logging = require("./logging.js")
const path = require("path")
const startgg = require("./startgg.js")

const FORMAT = "utf8";

/* Brings an older config up to date. Returns true if it changed.
   startggPageSize (one page size for every query) was replaced by a page size for
   each import query: their nodes cost different amounts (see startgg.js). Values are
   strings, as the settings form saves them. */
const migrate = (config) => {
    let changed = false
    if ("startggPageSize" in config) {
        delete config.startggPageSize
        changed = true
    }
    if (!("startggSetsPageSize" in config)) {
        config.startggSetsPageSize = String(startgg.DEFAULT_SETS_PAGE_SIZE)
        changed = true
    }
    if (!("startggEntrantsPageSize" in config)) {
        config.startggEntrantsPageSize = String(startgg.DEFAULT_ENTRANTS_PAGE_SIZE)
        changed = true
    }
    return changed
}

exports.read = () => new Promise((resolve, reject) => {
    let configPath = path.join(global.rootPath, "config.json")
    fs.readFile(configPath)
        .then(async (f) => {
            global.config = JSON.parse(f);
            logging.output(`Config read - ${configPath}`)
            if (migrate(global.config)) {
                await fs.writeFile(configPath, JSON.stringify(global.config), FORMAT)
                logging.output(`Config updated to separate sets and entrants page sizes - ${configPath}`)
            }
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