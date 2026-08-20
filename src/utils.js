exports.extractSlug = (slug) => {
    try {
        if (!["http://", "https://"].some((word) => slug.startsWith(word))) {
            return (slug.replaceAll("tournament/",""))
        }
        let splitUrl = slug.split("/")
        if (splitUrl[3] === "tournament") {
            return (splitUrl[4])
        } else {
            return (splitUrl[3])
        }
    } catch (e) {
        logging.outputError("Malformed tournament slug: '" + slug + "'")
        logging.outputError(e)
        return ("")
    }
}