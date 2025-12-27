var selectedTab = 0

$(document).ready(function () {
    /* LEFT SIDE */
    $("#show-tournaments").click(function () {
        populateTournaments();
    })
    $("#show-players").click(function () {
        populatePlayers();
    })
    $("#show-sets").click(function () {
        $(".main-table").hide()
        $("#sets").show()
    })
    $(".tab-selector").click(function () {
        $('.tab-selector').removeClass('selected');
        $(this).addClass('selected');
    })
    $("body").on("click", "button.load-tournament", function () {
        let slug = $(this).attr("tournament-slug")
        let name = $(this).attr("tournament-name")
        populateSets(slug, name)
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
        var currDate = Date.now()
        var startDate = new Date($("#date-start").val()).getTime() || null
        var endDate = new Date($("#date-end").val()).getTime() || null
        var taskString = `${$("#date-start").val() ? $("#date-start").val() + " -" : "Export H2H until"} ${$("#date-end").val() ? $("#date-end").val() : "Present Day"}`
        $("#in-progress-tasks").append(createExportH2HTask(currDate, taskString))
        console.log("Export")
        $("#fullscreen-wrapper").hide()
        $("#interface").css("opacity", "1")
        $("#fullscreen-wrapper>div").hide()
        window.electron.exportH2H(startDate, endDate)
            .then((resp) => {
                if (resp.error) {
                    errorExportH2HTask(currDate)
                } else {
                    completeExportH2HTask(currDate)
                }
            })
            .catch((e) => {
                console.error("Error in exportH2H")
                console.error(e)
                errorExportH2HTask(currDate)
            })
    })
    $("#add-tournament").click(function () {
        $("#fullscreen-wrapper").css("display", "flex")
        $("#add-tournament-form").css("display", "flex")
        $("#interface").css("opacity", "0.25")

        $("#api-warning").hide()
        $("#slug-warning").hide()
        $("#tournament-wrapper").hide()
        $("#events").hide()
    })
    $("#load-startgg-tournament").on("click", function () {
        console.log("Add tournament")
        window.electron.getTournamentEvents(sanitizeInput($("#tournament-slug").val()))
            .then((tournament) => {
                console.log(tournament)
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
                    $("#slug-warning").hide()
                    for (let event of tournament.events) {
                        var eTable = document.getElementById("events")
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
                    console.log(e)
                    $("#slug-warning").hide()
                }
            })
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
})

function populateTournaments() {
    selectedTab = 0
    window.electron.getAllTournaments().then((tournaments) => {
        tournaments.sort((a, b) => {
            return b.Date - a.Date
        })
        $("#tournaments tr:not(.header)").remove();
        $(".main-table").hide()

        var tTable = document.getElementById("tournaments")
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
            loadButton.setAttribute("tournament-name", tournament.Name)
            loadButton.setAttribute("tournament-slug", tournament.Slug)

            var deleteButton = document.createElement("button")
            deleteButton.innerHTML = `<i class="fa-solid fa-trash-can"></i>`
            deleteButton.classList.add("delete-tournament")
            deleteButton.setAttribute("tournament-name", tournament.Name)
            deleteButton.setAttribute("tournament-slug", tournament.Slug)

            cellName.innerHTML = tournament.Name
            cellDate.innerHTML = new Date(tournament.Date * 1000).toLocaleDateString("en-CA") //god bless Canada using YYYY-MM-DD 
            cellLoad.appendChild(loadButton)
            cellDelete.appendChild(deleteButton)
        }
        $("#tournaments").show()
    })
}

function populatePlayers() {
    selectedTab = 1
    window.electron.getAllPlayers().then((players) => {
        players.sort((a, b) => {
            return a.Name.toLowerCase() < b.Name.toLowerCase() ? -1 : 1
        })
        $("#players tr:not(.header)").remove();
        $(".main-table").hide()

        var pTable = document.getElementById("players")
        for (let player of players) {
            var row = pTable.insertRow(-1)

            var cellName = row.insertCell(0)
            var cellSlug = row.insertCell(1)
            var cellCharacter = row.insertCell(2)
            var cellCountry = row.insertCell(3)
            var cellIgnore = row.insertCell(4)
            cellIgnore.classList.add("centered")

            cellName.innerHTML = player.Name
            cellSlug.innerHTML = player.Slug
            cellCharacter.innerHTML = player.Character
            cellCountry.innerHTML = player.Country
            cellIgnore.innerHTML = player.Ignore ? "TRUE" : "FALSE"
        }
        $("#players").show()
    })
}

function populateSets(slug, name) {
    selectedTab = 3
    if (slug) {
        window.electron.loadTournamentSets(slug).then((sets) => {
            sets.sort((a, b) => {
                return a.ID - b.ID
            })
            $("#sets tr:not(.header)").remove();
            $(".main-table").hide()
            $("#show-sets").show()

            $('.tab-selector').removeClass('selected');
            $("#show-sets").addClass("selected")
            $("div.table").scrollTop()

            var sTable = document.getElementById("sets")
            sTable.setAttribute("slug", slug)
            $("#tournament-sets-name").html(name)
            for (let set of sets) {
                var row = sTable.insertRow(-1)
                row.setAttribute("id", set.ID)

                var cellPhase = row.insertCell(0)
                var cellRound = row.insertCell(1)
                var cellP1 = row.insertCell(2)
                var cellP2 = row.insertCell(3)
                var cellWinner = row.insertCell(4)
                var cellIgnore = row.insertCell(5)
                cellIgnore.classList.add("centered")

                cellPhase.innerHTML = set.Phase
                cellRound.innerHTML = set.Round
                cellP1.innerHTML = set.P1Name
                cellP1.setAttribute("slug", set.P1Slug)
                cellP2.innerHTML = set.P2Name
                cellP2.setAttribute("slug", set.P2Slug)
                cellWinner.innerHTML = set.Winner === 1 ? set.P1Name : set.P2Name
                cellWinner.setAttribute("winner", set.Winner)
                cellIgnore.innerHTML = set.Ignore ? "TRUE" : "FALSE"
            }
            $("#sets").show()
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
            populatePlayers();
            break;
        default:
            break;
    }
}

function sanitizeInput(string) {
    return string.replace(/</g, "&lt;")
}