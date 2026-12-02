var selectedTab = 0
var playerData = {
    page: 0,
    sortCol: "rating",
    sortDesc: true
}
var playersPage = 0
// What the Sets tab shows: { kind: "tournament", id: <slug> } or { kind: "event", id: <event id> }
var setsSource = null
var setsName = ""
var setsPage = 0
// Slugs of the tournaments whose events are shown in the Tournaments tab
var expandedTournaments = new Set()

$(document).ready(function () {
    /* LEFT SIDE */
    $("#show-tournaments").click(function () {
        populateTournaments();
    })
    $("#show-players").click(function () {
        populatePlayers();
    })
    $("#players").on("click", "#players-next-page", function () {
        playerData.playersPage++
        populatePlayers(playerData.playersPage)
    })
    $("#players").on("click", "#players-previous-page", function () {
        Math.max(0, playerData.playersPage--)
        populatePlayers(playerData.playersPage)
    })
    $("#players").on("click", "th", function () {
        if (playerData.sortCol === $(this).attr("col")) {
            playerData.sortDesc = !playerData.sortDesc
        }
        playerData.sortCol = $(this).attr("col")
        populatePlayers(0);
    })
    $("#show-sets").click(function () {
        $(".main-table").hide()
        $("#sets").show()
    })
    $("#sets").on("click", "#sets-next-page", function () {
        setsPage++
        populateSets(setsSource, setsName, setsPage)
    })
    $("#sets").on("click", "#sets-previous-page", function () {
        Math.max(0, setsPage--)
        populateSets(setsSource, setsName, setsPage)
    })
    $(".tab-selector").click(function () {
        $('.tab-selector').removeClass('selected');
        $(this).addClass('selected');
    })
    $("body").on("click", "button.load-tournament", function () {
        setsPage = 0
        setsSource = { kind: "tournament", id: $(this).attr("tournament-slug") }
        setsName = $(this).attr("tournament-name")
        populateSets(setsSource, setsName, 0)
    });
    $("body").on("click", "button.load-event", function () {
        setsPage = 0
        setsSource = { kind: "event", id: $(this).attr("event-id") }
        setsName = $(this).attr("event-name")
        populateSets(setsSource, setsName, 0)
    });
    //SHOW / HIDE A TOURNAMENT'S EVENTS
    $("#tournaments").on("click", "tr.tournament-row", function (el) {
        if ($(el.target).closest("button").length) {
            return
        }
        let slug = $(this).attr("tournament-slug")
        let expanded = !expandedTournaments.has(slug)
        expanded ? expandedTournaments.add(slug) : expandedTournaments.delete(slug)
        $(this).toggleClass("expanded", expanded)
        $("#tournaments tr.event-row").filter(function () {
            return $(this).attr("tournament-slug") === slug
        }).toggle(expanded)
    });
    //DELETE TOURNAMENT OR EVENT
    $("#tournaments").on("click", "td>button.delete-tournament, td>button.delete-event", function () {
        let isEvent = $(this).hasClass("delete-event")
        let id = isEvent ? $(this).attr("event-id") : $(this).attr("tournament-slug")
        let name = isEvent ? $(this).attr("event-name") : $(this).attr("tournament-name")
        let eventCount = Number($(this).attr("event-count")) || 0
        let warning = !isEvent && eventCount > 1 ? `${name} and its ${eventCount} events` : name
        $("#fullscreen-wrapper").css("display", "flex")
        $("#delete-tournament-form").css("display", "flex")
        $("#interface").css("opacity", "0.25")
        $("#delete-tournament-name").text(warning)
        $(".delete-wrapper>.yes").attr({ kind: isEvent ? "event" : "tournament", "delete-id": id, name: name })
    });
    $(".delete-wrapper>.yes").on("click", function () {
        let kind = $(this).attr("kind")
        let id = $(this).attr("delete-id")
        let name = $(this).attr("name")
        $("#fullscreen-wrapper").hide()
        $("#interface").css("opacity", "1")

        $("#fullscreen-wrapper>div").hide()
        let label = kind === "event" ? "Event" : "Tournament"
        let taskKey = deleteTaskKey(kind, id)
        $(`#ip-${taskKey}`).remove()
        $("#in-progress-tasks").append(createDeleteTask(taskKey, name, label))
        let request = kind === "event" ? window.electron.deleteEvent(id) : window.electron.deleteTournament(id)
        request
            .then((resp) => {
                if (resp.error) {
                    errorDeleteTask(taskKey, name, label)
                } else {
                    completeDeleteTask(taskKey, name, label)
                }
            }).catch((e) => {
                console.error(`Error deleting ${kind}`)
                console.error(e)
                errorDeleteTask(taskKey, name, label)
            })
    });
    $(".delete-wrapper>.no").on("click", function () {
        $("#fullscreen-wrapper").hide()
        $("#interface").css("opacity", "1")

        $("#fullscreen-wrapper>div").hide()
    });
    /* RIGHT SIDE */
    $("body").on("click", "div.in-progress-task", function (el) {
        $(this).attr("completed") && $(this).remove()
    })
    $("body")
        .on("mouseenter", "div.in-progress-task", function (el) {
            if ($(this).attr("completed")) {
                $(this).children(".in-progress-task-inner").css("opacity", "1")
                $(this).children(":not(.in-progress-task-inner)").css("filter", "brightness(0.25)")
            }
        }).on("mouseleave", "div.in-progress-task", function (el) {
            if ($(this).attr("completed")) {
                $(this).children(".in-progress-task-inner").css("opacity", "0")
                $(this).children(":not(.in-progress-task-inner)").css("filter", "brightness(1)")
            }
        })

    $("#settings").click(function () {
        window.electron.getConfig()
            .then((resp) => {
                $("#fullscreen-wrapper").css("display", "flex")
                $("#config-form").css("display", "flex")
                $("#interface").css("opacity", "0.25")
                $("#config-form").empty()
                for (let [key, value] of Object.entries(resp)) {
                    var elem = configElement(key, value)
                    $("#config-form").append(elem)
                }
                $("#config-form").append(`<button id="update-config-button">Update Config</button>`)
                $("#update-config-button").click(function () {
                    var currDate = Date.now()
                    var config = getSettingsObject("#config-form")
                    $("#fullscreen-wrapper").hide()
                    $("#interface").css("opacity", "1")
                    $("#fullscreen-wrapper>div").hide()
                    $("#in-progress-tasks").append(createUpdateConfigTask(currDate))
                    window.electron.updateConfig(config)
                        .then((resp) => {
                            if (resp.error) {
                                errorUpdateConfigTask(currDate)
                            } else {
                                completeUpdateConfigTask(currDate)
                                refreshTab()
                            }
                        })
                        .catch((e) => {
                            console.error("Error in updateConfig")
                            console.error(e)
                            errorUpdateConfigTask(currDate)
                        })
                })
            })
            .catch((e) => {
                console.error("Error in getConfig")
                console.error(e)
            })
    })
    $("#export-h2h").click(function () {
        $("#fullscreen-wrapper").css("display", "flex")
        $("#export-h2h-form").css("display", "flex")
        $("#interface").css("opacity", "0.25")
        $(".export-h2h-date").val("")
    })
    $("#export-h2h-button").click(function () {
        $("#fullscreen-wrapper").hide()
        $("#interface").css("opacity", "1")
        $("#fullscreen-wrapper>div").hide()
        calculateGlicko().then(() => {
            console.log("Glicko exported")
            exportH2H()
        })
    })
    $("#calculate-glicko").click(function () {
        calculateGlicko()
    })
    $("#add-tournament").click(function () {
        $("#fullscreen-wrapper").css("display", "flex")
        $("#add-tournament-form").css("display", "flex")
        $("#add-tournament-form>.table").hide()
        $("#interface").css("opacity", "0.25")

        $("#api-warning").hide()
        $("#slug-warning").hide()
        $("#tournament-wrapper").hide()
        $("#events").hide()
    })
    $("#bulk-add-tournaments").click(function () {
        openBulkAddDialog()
    })
    $("#bulk-open-csv").click(function () {
        window.electron.openCsv().then((text) => {
            if (text === null) {
                return
            }
            if (text?.error) {
                showBulkWarning(`Couldn't read the file: ${text.error}`)
                return
            }
            let column = eventIdColumn(text)
            $("#bulk-event-ids").val(column ? column.ids.join("\n") : text)
            column ? showBulkWarning(`Loaded the '${column.name}' column (${column.ids.length} ids)`, true) : showBulkWarning(null)
        })
    })
    $("#bulk-import-button").click(function () {
        let { ids, invalid } = parseEventIds($("#bulk-event-ids").val())
        if (invalid.length) {
            let shown = invalid.slice(0, 5).join(", ") + (invalid.length > 5 ? `, and ${invalid.length - 5} more` : "")
            showBulkWarning(`Not event ids: ${shown}. Remove them and try again.`)
            return
        }
        if (ids.length === 0) {
            showBulkWarning("Enter at least one event id")
            return
        }
        closeDialog()
        startBulkImport(ids)
    })
    // Opens the bulk dialog with the failed events filled in. Stops the click from
    // also clearing the task.
    $("body").on("click", "button.bulk-retry", function (el) {
        el.stopPropagation()
        openBulkAddDialog($(this).attr("event-ids"))
    })
    $("#merge-players").click(function () {
        getDBAutocomplete()
        $("#fullscreen-wrapper").css("display", "flex")
        $("#merge-player-form").css("display", "flex")
        $("#interface").css("opacity", "0.25")
    })
    $("#merge-player-button").click(function () {
        let mainPlayer = {
            name: $("#merge-main-player").attr("name"),
            slug: $("#merge-main-player").attr("slug")
        }
        let mergedPlayer = {
            name: $("#merge-merged-player").attr("name"),
            slug: $("#merge-merged-player").attr("slug")
        }
        console.log(mainPlayer)
        if (mainPlayer.slug && mergedPlayer.slug) {
            $("#fullscreen-wrapper").hide()
            $("#interface").css("opacity", "1")
            $("#fullscreen-wrapper>div").hide()
            window.electron.mergePlayer(mainPlayer.slug, mergedPlayer.slug)
                .then((resp) => {
                    if (resp.error) {
                        $("#in-progress-tasks").append(errorMergedPlayerTask(mainPlayer, mergedPlayer))
                    } else {
                        $("#in-progress-tasks").append(completeMergedPlayerTask(mainPlayer, mergedPlayer))
                    }
                })
        }
    })
    $("#load-startgg-tournament").on("click", function () {
        console.log("Add tournament")
        loadStartggTournament(sanitizeInput($("#tournament-slug").val()))

    });
    $("body").on("click", ".add-event", function () {
        let id = $(this).attr("event-id")
        if (id && !$(this).prop("disabled")) {
            // The dialog stays open so more of the tournament's events can be added
            $(this).text("Queued").prop("disabled", true)
            queueEventImport(id, $(this).attr("task-name") || "Add tournament")
        }
    });
    /* ALERT EXIT HANDLER */
    $("body").on("mousedown", function (el) {
        if (el.target.id.includes("fullscreen-wrapper")) {
            $("#fullscreen-wrapper").hide()
            $("#interface").css("opacity", "1")
            $("#fullscreen-wrapper>div").hide()
        }
    });
    $("#exit").click(function () {
        window.top.close();
    })
    $("#show-tournaments").click()
    autocompleteListneners()
})

// Queues one event's import, with its own task in the task panel
function queueEventImport(id, taskName) {
    $(`#ip-${id}`).remove()
    $("#in-progress-tasks").append(createAddTournamentTask(id, taskName))
    var refreshInterval = setInterval(() => {
        window.electron.tournamentProgress(id).then((resp) => {
            updateAddTournamentTask(id, resp)
        })
    }, 500)
    window.electron.addTournament(id)
        .then((resp) => {
            if (resp.error) {
                errorAddTournamentTask(id, resp.reason)
            } else {
                updateAddTournamentTask(id, resp, true)
            }
            clearInterval(refreshInterval)
        })
        .catch((e) => {
            console.error("Error in addTournament")
            console.error(e)
            errorAddTournamentTask(id)
            clearInterval(refreshInterval)
        })
}

/* BULK ADD EVENTS */

// ids: optional text to put in the box, replacing what's there
function openBulkAddDialog(ids) {
    $("#fullscreen-wrapper").css("display", "flex")
    $("#bulk-add-tournaments-form").css("display", "flex")
    $("#interface").css("opacity", "0.25")
    if (ids !== undefined) {
        $("#bulk-event-ids").val(ids)
    }
    showBulkWarning(null)
    $("#bulk-event-ids").focus()
}

function closeDialog() {
    $("#fullscreen-wrapper").hide()
    $("#interface").css("opacity", "1")
    $("#fullscreen-wrapper>div").hide()
}

// text: null hides the message. note: shown as information rather than an error.
function showBulkWarning(text, note = false) {
    $("#bulk-warning").text(text || "").toggleClass("note", note).toggle(Boolean(text))
}

// Event ids separated by commas or new lines (any whitespace too). Duplicates are
// dropped. invalid: the entries that aren't whole numbers.
function parseEventIds(text) {
    let ids = []
    let invalid = []
    for (let token of String(text).split(/[\s,]+/)) {
        token = token.replace(/^["']|["']$/g, "")
        if (token === "") {
            continue
        }
        if (/^\d+$/.test(token)) {
            ids.includes(token) || ids.push(token)
        } else {
            invalid.push(token)
        }
    }
    return { ids, invalid }
}

/* If a CSV's first row is a header naming an event id column (eventId, event_id,
   "Event ID", event...), returns { name, ids } with that column's values, so a file
   that also lists tournament ids doesn't queue those as events. Otherwise null. */
function eventIdColumn(text) {
    let lines = String(text).split(/\r?\n/).filter((line) => line.trim() !== "")
    if (lines.length < 2) {
        return null
    }
    let unquote = (cell) => cell.trim().replace(/^["']|["']$/g, "").trim()
    let header = lines[0].split(",").map(unquote)
    let index = header.findIndex((name) => /^event([\s_-]*id)?$/i.test(name))
    if (index === -1) {
        return null
    }
    let ids = lines.slice(1)
        .map((line) => unquote(line.split(",")[index] || ""))
        .filter((cell) => cell !== "")
    return { name: header[index], ids }
}

// Queues the events as one batch with a single task, and follows it until every event is done
function startBulkImport(ids) {
    window.electron.addEvents(ids)
        .then(({ batchId, queued, skipped }) => {
            $("#in-progress-tasks").append(createBulkImportTask(batchId, queued, skipped))
            let lastDone = 0
            let poll = () => window.electron.bulkProgress(batchId).then((progress) => {
                if (!progress) {
                    clearInterval(refreshInterval)
                    errorBulkImportTask(batchId, "Bulk import not found")
                    return
                }
                if (progress.done >= progress.total) {
                    clearInterval(refreshInterval)
                    completeBulkImportTask(batchId, progress)
                    return
                }
                updateBulkImportTask(batchId, progress)
                // Show newly imported events as they finish
                if (progress.done > lastDone) {
                    lastDone = progress.done
                    refreshTab()
                }
            })
            var refreshInterval = setInterval(poll, 1000)
            poll()
        })
        .catch((e) => {
            console.error("Error in addEvents")
            console.error(e)
            let key = `start-${Date.now()}`
            $("#in-progress-tasks").append(createBulkImportTask(key, ids.length, 0))
            errorBulkImportTask(key)
        })
}

function loadStartggTournament(slug) {
    window.electron.getTournamentEvents(slug)
        .then((tournament) => {
            if (tournament.hasOwnProperty("error")) {
                if (tournament.error === 0) {
                    $("#api-warning").show()
                }
                else if (tournament.error === 1) {
                    $("#slug-warning").show()
                }
                return
            }
            try {
                let image = tournament.images.find((el) => {
                    return el.type === "profile";
                })
                $("#tournament-image").attr("src", image?.url || "static/img/startgg.svg")
                $("#tournament-name").text(tournament.name)
                $("#tournament-date").text(new Date(tournament.endAt * 1000).toLocaleDateString("en-CA"))

                $("#events tr:not(.header)").remove();
                $("#tournament-wrapper").show()
                $("#events").show()
                $("#add-tournament-form>.table").show()
                $("#slug-warning").hide()
                // 1v1 events first, greyed-out ones last; within each group the order is unchanged
                let events = tournament.events.sort((a, b) => {
                    if (a.supported !== b.supported) {
                        return a.supported ? -1 : 1
                    }
                    let id = a?.videogame?.id - b?.videogame?.id
                    if (id != 0) {
                        return id
                    } else {
                        return b?.numEntrants - a.numEntrants
                    }
                })
                for (let event of events) {
                    var eTable = document.getElementById("events").getElementsByTagName('tbody')[0]
                    var row = eTable.insertRow(-1)

                    var cellName = row.insertCell(0)
                    var cellType = row.insertCell(1)
                    var cellEntrants = row.insertCell(2)
                    cellEntrants.classList.add("centered")
                    var cellSubmit = row.insertCell(3)
                    cellSubmit.classList.add("centered")

                    var submitButton = document.createElement("button")
                    submitButton.classList.add("add-event")
                    if (!event.supported) {
                        // Only 1v1 events can be imported
                        row.classList.add("unsupported")
                        row.title = "Only 1v1 events can be added"
                        submitButton.textContent = "1v1 only"
                        submitButton.disabled = true
                    } else if (event.importing) {
                        submitButton.textContent = "Queued"
                        submitButton.disabled = true
                    } else if (event.imported) {
                        // Importing again refreshes the event's sets and placings
                        submitButton.textContent = "Re-add"
                        submitButton.title = "Already imported. Adding it again updates it."
                        submitButton.classList.add("imported")
                    } else {
                        submitButton.textContent = "Add"
                    }
                    submitButton.setAttribute("event-id", event.id)
                    submitButton.setAttribute("task-name", `${tournament.name} - ${event.name}`)

                    cellName.textContent = event.name
                    cellType.innerHTML = `${event?.videogame?.name || "Unknown"} - ${event?.type === 1 ? "1v1" : "Teams"}`
                    cellEntrants.innerHTML = event.numEntrants
                    cellSubmit.appendChild(submitButton)
                }
            } catch (e) {
                console.error(e)
                $("#slug-warning").hide()
            }
        })
}

const exportH2H = () => new Promise((resolve, reject) => {
    var currDate = Date.now()
    var startDate = new Date($("#date-start").val()).getTime() || null
    var endDate = new Date($("#date-end").val()).getTime() || null
    var yBound = $("#h2h-y-bound").val() || 0
    var xBound = $("#h2h-x-bound").val() || 0
    var taskString = `${$("#date-start").val() ? $("#date-start").val() + " -" : "Export H2H until"} ${$("#date-end").val() ? $("#date-end").val() : "Present Day"}`
    $("#in-progress-tasks").append(createExportH2HTask(currDate, taskString))
    console.log("Export H2H")
    window.electron.exportH2H(startDate, endDate, yBound, xBound)
        .then((resp) => {
            if (resp.error) {
                errorExportH2HTask(currDate)
                resolve(0)
            } else {
                completeExportH2HTask(currDate)
                resolve(1)
            }
        })
        .catch((e) => {
            console.error("Error in exportH2H")
            console.error(e)
            errorExportH2HTask(currDate)
            resolve(0)
        })
})

const calculateGlicko = () => new Promise((resolve, reject) => {
    var currDate = Date.now()
    $("#in-progress-tasks").append(createCalculateGlickoTask(currDate))
    console.log("Calculate Glicko")
    window.electron.calculateGlicko()
        .then((resp) => {
            if (resp.error) {
                console.error("Error in calculateGlicko")
                console.error(resp.error)
                errorCalculateGlickoTask(currDate)
                resolve(0)
            } else {
                console.log("Glicko Calculated")
                completeCalculateGlickoTask(currDate)
                resolve(1)
            }
        })
        .catch((e) => {
            console.error("Error in calculateGlicko")
            console.error(e)
            errorCalculateGlickoTask(currDate)
            resolve(0)
        })
})

function populateTournaments() {
    selectedTab = 0
    window.electron.getAllTournaments().then((tournaments) => {
        tournaments.sort((a, b) => {
            return b.date - a.date
        })
        $("#tournaments tr:not(.header)").remove();
        $(".main-table").hide()

        var tTable = document.getElementById("tournaments").getElementsByTagName('tbody')[0]
        for (let tournament of tournaments) {
            let expanded = expandedTournaments.has(tournament.slug)
            var row = tTable.insertRow(-1)
            row.classList.add("tournament-row")
            row.classList.toggle("expanded", expanded)
            row.setAttribute("tournament-slug", tournament.slug)

            var cellName = row.insertCell(0)
            var cellDate = row.insertCell(1)
            var cellLoad = row.insertCell(2)
            cellLoad.classList.add("centered")
            var cellDelete = row.insertCell(3)
            cellDelete.classList.add("centered")

            var loadButton = document.createElement("button")
            loadButton.textContent = tournament.events.length > 1 ? "Load all" : "Load"
            loadButton.classList.add("load-tournament")
            loadButton.setAttribute("tournament-name", tournament.name)
            loadButton.setAttribute("tournament-slug", tournament.slug)

            var deleteButton = document.createElement("button")
            deleteButton.innerHTML = `<i class="fa-solid fa-trash-can"></i>`
            deleteButton.title = "Delete the tournament and all its events"
            deleteButton.classList.add("delete-tournament")
            deleteButton.setAttribute("tournament-name", tournament.name)
            deleteButton.setAttribute("tournament-slug", tournament.slug)
            deleteButton.setAttribute("event-count", tournament.events.length)

            var caret = document.createElement("span")
            caret.classList.add("expand-caret")
            caret.innerHTML = `<i class="fa-solid fa-caret-right"></i>`
            var name = document.createElement("span")
            name.textContent = tournament.name
            var count = document.createElement("span")
            count.classList.add("event-count")
            count.textContent = `${tournament.events.length} event${tournament.events.length === 1 ? "" : "s"}`
            cellName.append(caret, name, count)
            cellDate.innerHTML = new Date(tournament.date * 1000).toLocaleDateString("en-CA") //god bless Canada using YYYY-MM-DD
            cellLoad.appendChild(loadButton)
            cellDelete.appendChild(deleteButton)

            for (let event of tournament.events) {
                var eRow = tTable.insertRow(-1)
                eRow.classList.add("event-row")
                eRow.setAttribute("tournament-slug", tournament.slug)
                eRow.style.display = expanded ? "" : "none"

                var eCellName = eRow.insertCell(0)
                var eCellInfo = eRow.insertCell(1)
                var eCellLoad = eRow.insertCell(2)
                eCellLoad.classList.add("centered")
                var eCellDelete = eRow.insertCell(3)
                eCellDelete.classList.add("centered")

                let fullName = `${tournament.name} - ${event.name}`
                var eLoadButton = document.createElement("button")
                eLoadButton.textContent = "Load"
                eLoadButton.classList.add("load-event")
                eLoadButton.setAttribute("event-id", event.id)
                eLoadButton.setAttribute("event-name", fullName)

                var eDeleteButton = document.createElement("button")
                eDeleteButton.innerHTML = `<i class="fa-solid fa-trash-can"></i>`
                eDeleteButton.title = "Delete this event"
                eDeleteButton.classList.add("delete-event")
                eDeleteButton.setAttribute("event-id", event.id)
                eDeleteButton.setAttribute("event-name", fullName)

                eCellName.textContent = event.name
                if (event.legacy) {
                    eCellName.classList.add("legacy")
                    eCellName.title = "Imported before events were recorded. Add the event again to replace this entry."
                }
                eCellInfo.textContent = `${event.attendees ?? "?"} entrants, ${event.sets} sets`
                eCellLoad.appendChild(eLoadButton)
                eCellDelete.appendChild(eDeleteButton)
            }
        }
        $("#tournaments").show()
    })
}

function populatePlayers(page = 0, scrollTop = true) {
    playerData.page = page
    selectedTab = 1
    window.electron.getAllPlayers().then((players) => {
        //alphabetical
        players.sort((a, b) => {
            if (a.name.toLowerCase() < b.name.toLowerCase())
                return -1
            if (a.name.toLowerCase() > b.name.toLowerCase())
                return 1
            return 0
        })
        //sort by name first
        players.sort((a, b) => { return a.name.localeCompare(b.name) })
        //then by what is requested
        if (["name", "slug", "character", "country"].includes(playerData.sortCol)) {
            players.sort((a, b) => {
                return playerData.sortDesc
                    ? a[playerData.sortCol].localeCompare(b[playerData.sortCol])
                    : b[playerData.sortCol].localeCompare(a[playerData.sortCol])
            })
        } else {
            players.sort((a, b) => {
                return playerData.sortDesc
                    ? b[playerData.sortCol] - a[playerData.sortCol]
                    : a[playerData.sortCol] - b[playerData.sortCol]
            })
        }

        $("#players tr:not(.header)").remove();
        $(".main-table").hide()

        var pTable = document.getElementById("players").getElementsByTagName('tbody')[0]
        let n = (page * 250) + 1;
        if (page > 0) {
            var row = pTable.insertRow(-1)
            var cell = row.insertCell()
            cell.innerHTML = "Previous page"
            cell.colSpan = 7
            cell.classList.add("centered")
            cell.classList.add("table-change-page")
            cell.id = "players-previous-page"
        }
        for (let player of players.slice(page * 250, (page + 1) * 250)) {
            var row = pTable.insertRow(-1)

            var cellN = row.insertCell(0)
            var cellRating = row.insertCell(1)
            var cellName = row.insertCell(2)
            var cellSlug = row.insertCell(3)
            var cellCharacter = row.insertCell(4)
            var cellCountry = row.insertCell(5)
            var cellIgnore = row.insertCell(6)
            cellIgnore.classList.add("centered")

            cellN.innerHTML = n++
            cellName.innerHTML = player.name
            cellSlug.innerHTML = player.slug
            cellCharacter.innerHTML = player.character
            cellCountry.innerHTML = player.country
            cellRating.innerHTML = player.rating
            cellIgnore.innerHTML = player.ignore === 0 ? "FALSE" : "TRUE"
        }
        if (((page + 1) * 250) < players.length) {
            var row = pTable.insertRow(-1)
            var cell = row.insertCell()
            cell.innerHTML = "Next page"
            cell.colSpan = 7
            cell.classList.add("centered")
            cell.classList.add("table-change-page")
            cell.id = "players-next-page"
        }
        $("#players").show()
        scrollTop && $(".table").scrollTop(0)
    })
}

function populateSets(source, name, page) {
    selectedTab = 3
    if (source) {
        let request = source.kind === "event"
            ? window.electron.loadEventSets(source.id)
            : window.electron.loadTournamentSets(source.id)
        request.then((sets) => {
            // When sets come from more than one event, say which event each is from
            let multipleEvents = new Set(sets.map((set) => set.eventId)).size > 1
            sets.sort((a, b) => {
                return a.id - b.id
            })
            $("#sets tr:not(.header)").remove();
            $(".main-table").hide()
            $("#show-sets").show()

            $('.tab-selector').removeClass('selected');
            $("#show-sets").addClass("selected")
            $("div.table").scrollTop()

            var sTable = document.getElementById("sets").getElementsByTagName('tbody')[0]
            $("#tournament-sets-name").text(name)
            if (page > 0) {
                var row = sTable.insertRow(-1)
                var cell = row.insertCell()
                cell.innerHTML = "Previous page"
                cell.colSpan = 6
                cell.classList.add("centered")
                cell.classList.add("table-change-page")
                cell.id = "sets-previous-page"
            }
            let n = (page * 250) + 1;
            for (let set of sets.slice(page * 250, (page + 1) * 250)) {
                var row = sTable.insertRow(-1)
                row.setAttribute("id", set.id)

                var cellN = row.insertCell(0)
                cellN.classList.add("centered")
                var cellPhase = row.insertCell(1)
                var cellRound = row.insertCell(2)
                var cellP1 = row.insertCell(3)
                var cellP2 = row.insertCell(4)
                var cellIgnore = row.insertCell(5)
                cellIgnore.classList.add("centered")

                cellN.innerHTML = n++
                cellPhase.textContent = multipleEvents ? `${set.eventName} - ${set.phase}` : set.phase
                cellRound.innerHTML = set.round
                cellP1.innerHTML = set.p1Name
                cellP1.setAttribute("slug", set.p1Slug)
                cellP2.innerHTML = set.p2Name
                cellP2.setAttribute("slug", set.p2Slug)
                set.winner === 1 ? cellP1.style.color = "#ffffbf" : cellP2.style.color = "#ffffbf"
                cellIgnore.innerHTML = set.ignore === 0 ? "FALSE" : "TRUE"
            }
            if (((page + 1) * 250) < sets.length) {
                var row = sTable.insertRow(-1)
                var cell = row.insertCell()
                cell.innerHTML = "Next page"
                cell.colSpan = 6
                cell.classList.add("centered")
                cell.classList.add("table-change-page")
                cell.id = "sets-next-page"
            }
            $("#sets").show()
            $(".table").scrollTop(0)
        })
    }
}

function configElement(item, value) {
    let itemDiv = $("<div class='item'></div>").attr("id", item)
    itemDiv.append($("<span class='title item'>" + item + "</span>"))
    switch (value) {
        case "true":
            item = $("<input type='checkbox' class='input checkbox'></input>").prop("checked", value)
            itemDiv.append(item)
            break;
        case "false":
            item = $("<input type='checkbox' class='input checkbox'></input>")
            itemDiv.append(item)
            break;
        default:
            itemDiv.append($("<input type='text' class='input'></input>").val(value))
            break;
    }
    return itemDiv
}

const containsDiv = (element) => {
    for (let x of element) {
        if ($(x).is("div")) {
            return true
        }
    }
    return false;
}

function getSettingsObject(element) {
    let json = {}
    if (!containsDiv($(element).children())) {
        let el = $(element).children()[1]
        switch ($(el).attr('type')) {
            case 'checkbox':
                return el.checked ? "true" : "false";
            default:
                return $(el).val();
        }

    }
    $(element).children("div").each((k, v) => {
        json[$(v).attr("id")] = getSettingsObject(v)
    })
    return json;
}

function refreshTab() {
    switch (selectedTab) {
        case 0:
            populateTournaments()
            break;
        case 1:
            populatePlayers(playerData.playersPage, false);
            break;
        default:
            break;
    }
}

function sanitizeInput(string) {
    return string.replace(/</g, "&lt;")
}