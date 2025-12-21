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
    /* RIGHT SIDE */
    $("#add-tournament").click(function () {
        $("#fullscreen-wrapper").css("display", "flex")
        $("#add-tournament-form").css("display", "flex")
        $("#interface").css("opacity", "0.25")

        $("#slug-warning").hide()
        $("#tournament-wrapper").hide()
        $("#events").hide()

        $("body").on("click", function (el) {
            if (!Boolean(el.target.closest("#add-tournament-form")) && !el.target.id.includes("add-tournament")) {
                $("#fullscreen-wrapper").hide()
                $("#add-tournament-form").hide()
                $("#interface").css("opacity", "1")
            }
        });
        $("#load-startgg-tournament").on("click", function () {
            window.electron.getTournamentEvents(sanitizeInput($("#tournament-slug").val())).then((tournament) => {
                if (!tournament.hasOwnProperty("events")) {
                    $("#slug-warning").show()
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

                        cellName.innerHTML = event.name
                        cellType.innerHTML = `${event?.videogame?.name || "Unknown"} - ${event?.type === 1 ? "1v1" : "Teams"}`
                        cellEntrants.innerHTML = event.numEntrants
                        cellSubmit.appendChild(submitButton)
                    }
                    $(".add-event").on("click", function () {
                        let id = $(this).attr("event-id")
                        if (id) {
                            window.electron.addTournament(id).then((resp) => {
                                console.log(resp)
                            })
                        }
                    });
                } catch (e) {
                    console.log(e)
                    $("#slug-warning").hide()
                }
            })
        });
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

            var loadButton = document.createElement("button")
            loadButton.innerHTML = "Load"
            loadButton.classList.add("load-tournament")
            loadButton.setAttribute("tournament-name", tournament.Name)
            loadButton.setAttribute("tournament-slug", tournament.Slug)

            cellName.innerHTML = tournament.Name
            cellDate.innerHTML = new Date(tournament.Date * 1000).toLocaleDateString("en-CA") //god bless Canada using YYYY-MM-DD 
            cellLoad.appendChild(loadButton)
        }
        $(".load-tournament").on("click", function () {
            let slug = $(this).attr("tournament-slug")
            let name = $(this).attr("tournament-name")

            populateSets(slug, name)
        });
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

function refreshTab() {
    switch (selectedTab) {
        case 0:
            populateTournaments()
            break;
        case 1:
            populatePlayers();
            break;
    }
}

function sanitizeInput(string) {
    return string.replace(/</g, "&lt;")
}