exports.extractSlug = (slug) => {
    try {
        if (!["http://", "https://"].some((word) => slug.startsWith(word))) {
            return (slug)
        }
        let splitUrl = slug.split("/")
        if (splitUrl[3] === "tournament") {
            return (splitUrl[4])
        } else {
            return (splitUrl[3])
        }
    } catch (e) {
        console.error("Malformed tournament slug: '" + slug + "'")
        console.error(e)
        return ("")
    }
}