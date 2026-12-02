var selectedTab = 0
var playerData = {
    page: 0,
    sortCol: "rating",
    sortDesc: true
}
var playersPage = 0
var setsSlug = ""
var setsName = ""
var setsPage = 0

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
        populateSets(setsSlug, setsName, setsPage)
    })
    $("#sets").on("click", "#sets-previous-page", function () {
        Math.max(0, setsPage--)
        populateSets(setsSlug, setsName, setsPage)
    })
    $(".tab-selector").click(function () {
        $('.tab-selector').removeClass('selected');
        $(this).addClass('selected');
    })
    $("body").on("click", "button.load-tournament", function () {
        setsSlug = $(this).attr("tournament-slug")
        setsName = $(this).attr("tournament-name")
        populateSets(setsSlug, setsName, 0)
    });
    //DELETE TOURNAMENT
    $("body").on("click", "td>button.delete-tournament", function () {
        let slug = $(this).attr("tournament-slug")
        let name = $(this).attr("tournament-name")
        $("#fullscreen-wrapper").css("display", "flex")
        $("#delete-tournament-form").css("display", "flex")
        $("#interface").css("opacity", "0.25")
        $("#delete-tournament-name").text(name)
        $(".delete-wrapper>.yes").attr({ slug: slug, name: name })
    });
    $(".delete-wrapper>.yes").on("click", function () {
        let slug = $(this).attr("slug")
        let name = $(this).attr("name")
        $("#fullscreen-wrapper").hide()
        $("#interface").css("opacity", "1")

        $("#fullscreen-wrapper>div").hide()
        $("#in-progress-tasks").append(createDeleteTournamentTask(slug, name))
        window.electron.deleteTournament(slug)
            .then((resp) => {
                if (resp.error) {
                    errorDeleteTournamentTask(slug)
                } else {
                    completeDeleteTournamentTask(slug)
                }
            }).catch((e) => {
                console.error("Error in deleteTournament")
                console.error(e)
                errorDeleteTournamentTask(slug)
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
        $("#fullscreen-wrapper").css("display", "flex")
        $("#bulk-add-tournaments-form").css("display", "flex")
        $("#interface").css("opacity", "0.25")

        $("#api-warning").hide()
        $("#slug-warning").hide()
        $("#tournament-wrapper").hide()
        $("#events").hide()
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
        if (id) {
            $("#fullscreen-wrapper").hide()
            $("#interface").css("opacity", "1")
            $("#fullscreen-wrapper>div").hide()
            $("#in-progress-tasks").append(createAddTournamentTask(id, $(this).attr("tournament-name") || "Add tournament"))
            var refreshInterval = setInterval(() => {
                window.electron.tournamentProgress(id).then((resp) => {
                    updateAddTournamentTask(id, resp)
                })
            }, 500)
            window.electron.addTournament(id)
                .then((resp) => {
                    if (resp.error) {
                        errorAddTournamentTask(id)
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
                let events = tournament.events.sort((a, b) => {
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
                    submitButton.innerHTML = "Add"
                    submitButton.classList.add("add-event")
                    submitButton.setAttribute("event-id", event.id)
                    submitButton.setAttribute("tournament-name", tournament.name)

                    cellName.innerHTML = event.name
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
            var row = tTable.insertRow(-1)

            var cellName = row.insertCell(0)
            var cellDate = row.insertCell(1)
            var cellLoad = row.insertCell(2)
            cellLoad.classList.add("centered")
            var cellDelete = row.insertCell(3)
            cellDelete.classList.add("centered")

            var loadButton = document.createElement("button")
            loadButton.innerHTML = "Load"
            loadButton.classList.add("load-tournament")
            loadButton.setAttribute("tournament-name", tournament.name)
            loadButton.setAttribute("tournament-slug", tournament.slug)

            var deleteButton = document.createElement("button")
            deleteButton.innerHTML = `<i class="fa-solid fa-trash-can"></i>`
            deleteButton.classList.add("delete-tournament")
            deleteButton.setAttribute("tournament-name", tournament.name)
            deleteButton.setAttribute("tournament-slug", tournament.slug)

            cellName.innerHTML = tournament.name
            cellDate.innerHTML = new Date(tournament.date * 1000).toLocaleDateString("en-CA") //god bless Canada using YYYY-MM-DD 
            cellLoad.appendChild(loadButton)
            cellDelete.appendChild(deleteButton)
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

function populateSets(slug, name, page) {
    selectedTab = 3
    if (slug) {
        window.electron.loadTournamentSets(slug).then((sets) => {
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
            sTable.setAttribute("slug", slug)
            $("#tournament-sets-name").html(name)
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
                cellPhase.innerHTML = set.phase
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