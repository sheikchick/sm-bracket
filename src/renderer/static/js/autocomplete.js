var autocompletePlayers = [];
var selectedIndicator = "main"

function getDBAutocomplete() {
    window.electron.getAllPlayers().then((players) => {
        console.log("Autocomplete setup")
        autocompletePlayers = players.sort(function compare(a, b) {
            if (a.name.toLowerCase() < b.name.toLowerCase()) {
                return -1;
            }
            if (b.name.toLowerCase() < a.name.toLowerCase()) {
                return 1;
            }
            return 0;
        })
    })
}

function autocompleteListneners() {
    $(".autocomplete").on("click", function (el) {
        let slug = $(el.target).attr("slug")
        let player = autocompletePlayers.find((el) => el.slug === slug)
        $(`#merge-${selectedIndicator}-player-input`).val(player.name)

        let truncatedName = player.name.length > 12 ? player.name.substring(0, 12) + '...' : player.name
        $(`#merge-${selectedIndicator}-player`).val(`${truncatedName} | ${player.slug}`)
        $(`#merge-${selectedIndicator}-player`).attr("name", player.name)
        $(`#merge-${selectedIndicator}-player`).attr("slug", player.slug)
    });
    $(".merge-player-name").on("blur", function (el) {
        setTimeout(() => {
            if (el.target.id.includes('merge-main-player-input')) {
                $("#main-autocomplete").hide()
            }
            if (el.target.id.includes('merge-merged-player-input')) {
                $("#merged-autocomplete").hide()
            }
        }, 200)
    })
    $("body").on("click", function (el) {
        if (!el.target.id.includes('merge-main-player-input')) {
            $("#main-autocomplete").hide()
        }
        if (!el.target.id.includes('merge-merged-player-input')) {
            $("#merged-autocomplete").hide()
        }
    });

    $(".merge-player-name").on("click", function (el) {
        showResults(`${el.target.id.split("-")[1]}-autocomplete`, el.target.value)
    });
}

function autocompleteMatch(input) {
    if (input == '') {
        return [];
    }
    var reg = new RegExp(input.toLowerCase())
    return autocompletePlayers.filter((player) => {
        return player.name.toLowerCase().match(reg)
    });
}

function showResults(id, val) {
    indicator = id.split("-")[0]
    selectedIndicator = indicator
    res = document.getElementById(`${indicator}-autocomplete`);
    res.innerHTML = '';
    let list = '';
    let terms = autocompleteMatch(val);
    for (i = 0; i < terms.length; i++) {
        list += `<li class="autocomplete-item" index="${i + 1}" slug="${terms[i].slug}">${terms[i].name}</li>`;
    }
    res.innerHTML = '<ul>' + list + '</ul>';
    $(res).show();
}