function createAddTournamentTask(tournamentSlug, tournamentName) {
    return `<div class="in-progress-task" id="ip-${tournamentSlug}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Add Tournament</span>
                <span class="in-progress-tournament-name">${tournamentName}</span>
                <div class="attendees progress-bar-background">
                    <div class="progress-bar-label">
                        <span class="tag">Attendees</span>
                        <span class="count">0/0</span>
                        <span class="percent">0%</span>
                    </div>
                    <div class="attendees progress-bar"></div>
                </div>
                <div class="sets progress-bar-background">
                    <div class="progress-bar-label">
                        <span class="tag">Sets</span>
                        <span class="count">0/0</span>
                        <span class="percent">0%</span>
                    </div>
                    <div class="sets progress-bar"></div>
                </div>
            </div>`
}

function updateAddTournamentTask(tournamentSlug, progress, completed = false) {
    let attendeesMax = progress?.["attendees"]?.["max"] || 0
    let setsMax = progress?.["sets"]?.["max"] || 0

    let attendeesCurrent = completed ? attendeesMax : progress?.["attendees"]?.["current"] || 0
    let setsCurrent = completed ? setsMax : progress?.["sets"]?.["current"] || 0

    let attendeesPercent = completed ? 100 : Math.round((attendeesCurrent / attendeesMax) * 100) || 0
    let setsPercent = completed ? 100 : Math.round((setsCurrent / setsMax) * 100) || 0

    $(`#ip-${tournamentSlug}>.attendees>.progress-bar-label>.count`).text(`${attendeesCurrent}/${attendeesMax}`)
    $(`#ip-${tournamentSlug}>.sets>.progress-bar-label>.count`).text(`${setsCurrent}/${setsMax}`)
    $(`#ip-${tournamentSlug}>.attendees>.progress-bar-label>.percent`).text(`${attendeesPercent}%`)
    $(`#ip-${tournamentSlug}>.sets>.progress-bar-label>.percent`).text(`${setsPercent}%`)
    $(`#ip-${tournamentSlug}>.attendees>.progress-bar`).css({ width: `${attendeesPercent}%` })
    $(`#ip-${tournamentSlug}>.sets>.progress-bar`).css({ width: `${setsPercent}%` })
    if (completed) {
        $(`#ip-${tournamentSlug}`).attr({ completed: true })
        $(`#ip-${tournamentSlug}`).addClass("completed")
        $(`#ip-${tournamentSlug}>.task-name`).text(`Completed Task - Add Tournament`)
        setTimeout(() => {
            $(`#ip-${tournamentSlug}>.progress-bar-background`).hide()
        }, 2500)
        refreshTab()
    }
}

function errorAddTournamentTask(tournamentSlug) {
    $(`#ip-${tournamentSlug}`).attr({ completed: true })
    $(`#ip-${tournamentSlug}`).addClass("error")
    $(`#ip-${tournamentSlug}>.task-name`).text(`Error in Task - Add Tournament`)

    $(`#ip-${tournamentSlug}>.progress-bar-background>.progress-bar-label`).html(`ERROR`)
    $(`#ip-${tournamentSlug}>.progress-bar-background>.progress-bar-label`).css({ "background-color": "#FF0000" })
    refreshTab()
}

function createDeleteTournamentTask(tournamentSlug, tournamentName) {
    return `<div class="in-progress-task" id="ip-${tournamentSlug}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Delete Tournament</span>
                <span class="in-progress-tournament-name">${tournamentName}</span>
            </div>`
}

function completeDeleteTournamentTask(tournamentSlug) {
    $(`#ip-${tournamentSlug}`).attr({ completed: true })
    $(`#ip-${tournamentSlug}`).addClass("completed")
    $(`#ip-${tournamentSlug}>.task-name`).text(`Completed Task - Delete Tournament`)
    refreshTab()
}

function errorDeleteTournamentTask(tournamentSlug) {
    $(`#ip-${tournamentSlug}`).attr({ completed: true })
    $(`#ip-${tournamentSlug}`).addClass("error")
    $(`#ip-${tournamentSlug}>.task-name`).text(`Error in Task - Delete Tournament`)
    refreshTab()
}

function createExportH2HTask(date, taskString) {
    return `<div class="in-progress-task" id="ip-export-h2h-${date}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Export H2H</span>
                <span class="in-progress-tournament-name">${taskString}</span>
            </div>`
}

function completeExportH2HTask(date) {
    $(`#ip-export-h2h-${date}`).attr({ completed: true })
    $(`#ip-export-h2h-${date}`).addClass("completed")
    $(`#ip-export-h2h-${date}>.task-name`).text(`Completed Task - Export H2H`)
    refreshTab()
}

function errorExportH2HTask(date) {
    $(`#ip-export-h2h-${date}`).attr({ completed: true })
    $(`#ip-export-h2h-${date}`).addClass("error")
    $(`#ip-export-h2h-${date}>.task-name`).text(`Error in Task - Export H2H`)
    refreshTab()
}

function createUpdateConfigTask(date) {
    return `<div class="in-progress-task" id="ip-update-config-${date}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Update Config</span>
                <span class="in-progress-tournament-name>Update Config</span>
            </div>`
}

function completeUpdateConfigTask(date) {
    $(`#ip-update-config-${date}`).attr({ completed: true })
    $(`#ip-update-config-${date}`).addClass("completed")
    $(`#ip-update-config-${date}>.task-name`).text(`Completed Task - Update Config`)
    refreshTab()
}

function errorUpdateConfigTask(date) {
    $(`#ip-update-config-${date}`).attr({ completed: true })
    $(`#ip-update-config-${date}`).addClass("error")
    $(`#ip-update-config-${date}>.task-name`).text(`Error in Task - Update Config`)
    refreshTab()
}