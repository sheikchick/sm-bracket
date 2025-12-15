const fs = require("fs/promises");

const configPath = './config.json';
const FORMAT = "utf8";

exports.read = (onConfigRead) => fs.readFile(configPath)
    .then((f) => {
        global.config = JSON.parse(f);
        onConfigRead();
    });