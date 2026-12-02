function createAddTournamentTask(tournamentSlug, tournamentName) {
    return `<div class="in-progress-task" id="ip-${tournamentSlug}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Add Tournament</span>
                <span class="task-string">${tournamentName}</span>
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
    // A progress poll can still answer after the task has finished; ignore it
    if (!completed && $(`#ip-${tournamentSlug}`).attr("completed")) {
        return
    }
    if (!completed) {
        $(`#ip-${tournamentSlug}>.task-name`).text(progress?.queued
            ? `Queued #${progress.queued} - Add Tournament`
            : `Task - Add Tournament`)
    }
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

// reason: optional text explaining why the event was not added
function errorAddTournamentTask(tournamentSlug, reason) {
    $(`#ip-${tournamentSlug}`).attr({ completed: true })
    $(`#ip-${tournamentSlug}`).addClass("error")
    $(`#ip-${tournamentSlug}>.task-name`).text(`Error in Task - Add Tournament`)

    $(`#ip-${tournamentSlug}>.progress-bar-background>.progress-bar-label`).html(`ERROR`)
    $(`#ip-${tournamentSlug}>.progress-bar-background>.progress-bar-label`).css({ "background-color": "#FF0000" })
    if (reason) {
        $(`#ip-${tournamentSlug}>.task-string`).text(reason)
        $(`#ip-${tournamentSlug}>.progress-bar-background`).hide()
    }
    refreshTab()
}

/* BULK IMPORT: one task for a whole list of events */
function createBulkImportTask(batchId, queued, skipped) {
    let task = $(`<div class="in-progress-task" id="ip-bulk-${batchId}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Bulk Add Events</span>
                <span class="task-string"></span>
                <span class="bulk-current"></span>
                <div class="events progress-bar-background">
                    <div class="progress-bar-label">
                        <span class="tag">Events</span>
                        <span class="count">0/${queued}</span>
                        <span class="percent">0%</span>
                    </div>
                    <div class="events progress-bar"></div>
                </div>
                <div class="bulk-failed"></div>
                <button class="bulk-retry">Retry failed events</button>
            </div>`)
    task.children(".task-string").text(`${queued} queued` + (skipped ? `, ${skipped} already imported` : ""))
    return task
}

// progress: what bulkProgress returns
function updateBulkImportTask(batchId, progress) {
    let task = $(`#ip-bulk-${batchId}`)
    if (!progress || task.attr("completed")) {
        return
    }
    let percent = Math.round((progress.done / progress.total) * 100) || 0
    task.find(".events>.progress-bar-label>.count").text(`${progress.done}/${progress.total}`)
    task.find(".events>.progress-bar-label>.percent").text(`${percent}%`)
    task.find(".events.progress-bar").css({ width: `${percent}%` })

    let failed = progress.failed.length
    task.children(".task-string").text(`${progress.done - failed} added` + (failed ? `, ${failed} failed` : "")
        + ` of ${progress.total}` + (progress.skipped ? `, ${progress.skipped} already imported` : ""))

    let current = progress.current
    if (current) {
        let p = current.progress || {}
        let detail = p.sets?.max ? ` - sets ${p.sets.current}/${p.sets.max}, entrants ${p.attendees.current}/${p.attendees.max}` : ""
        task.children(".bulk-current").text(`${p.name || `Event ${current.id}`}${detail}`)
    } else {
        task.children(".bulk-current").text("")
    }
}

// Shows the result. If events failed, lists them with the reasons and offers to retry them.
function completeBulkImportTask(batchId, progress) {
    let task = $(`#ip-bulk-${batchId}`)
    let failed = progress?.failed || []
    task.attr({ completed: true })
    task.addClass(failed.length ? "error" : "completed")
    task.children(".task-name").text(failed.length ? `Completed with errors - Bulk Add Events` : `Completed Task - Bulk Add Events`)
    task.children(".bulk-current").text("")
    task.children(".progress-bar-background").hide()
    if (progress) {
        task.children(".task-string").text(`${progress.total - failed.length} added` + (failed.length ? `, ${failed.length} failed` : "")
            + (progress.skipped ? `, ${progress.skipped} already imported` : ""))
    }
    if (failed.length) {
        let list = task.children(".bulk-failed").empty().show()
        for (let f of failed) {
            list.append($("<div></div>").text(`${f.id}${f.name ? ` (${f.name})` : ""}: ${f.reason}`))
        }
        task.children(".bulk-retry").attr("event-ids", failed.map((f) => f.id).join("\n")).show()
    }
    refreshTab()
}

function errorBulkImportTask(batchId, reason) {
    let task = $(`#ip-bulk-${batchId}`)
    task.attr({ completed: true })
    task.addClass("error")
    task.children(".task-name").text(`Error in Task - Bulk Add Events`)
    task.children(".task-string").text(reason || "Error starting the bulk import")
    task.children(".bulk-current").text("")
    task.children(".progress-bar-background").hide()
}

// Task element ids can't hold every character a slug or event id might, so keep only the safe ones
function deleteTaskKey(kind, id) {
    return `delete-${kind}-${String(id).replace(/[^A-Za-z0-9_-]/g, "_")}`
}

// label: "Tournament" or "Event"
function createDeleteTask(taskKey, name, label) {
    let task = $(`<div class="in-progress-task" id="ip-${taskKey}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Delete ${label}</span>
                <span class="task-string"></span>
            </div>`)
    task.children(".task-string").text(name)
    return task
}

function completeDeleteTask(taskKey, name, label) {
    $(`#ip-${taskKey}`).attr({ completed: true })
    $(`#ip-${taskKey}`).addClass("completed")
    $(`#ip-${taskKey}>.task-name`).text(`Completed Task - Delete ${label}`)
    $(`#ip-${taskKey}>.task-string`).text(`'${name}' deleted`)
    refreshTab()
}

function errorDeleteTask(taskKey, name, label) {
    $(`#ip-${taskKey}`).attr({ completed: true })
    $(`#ip-${taskKey}`).addClass("error")
    $(`#ip-${taskKey}>.task-name`).text(`Error in Task - Delete ${label}`)
    $(`#ip-${taskKey}>.task-string`).text(`Error deleting '${name}'`)
    refreshTab()
}

function createExportH2HTask(date, taskString) {
    return `<div class="in-progress-task" id="ip-export-h2h-${date}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Export H2H</span>
                <span class="task-string">${taskString}</span>
            </div>`
}

function completeExportH2HTask(date) {
    $(`#ip-export-h2h-${date}`).attr({ completed: true })
    $(`#ip-export-h2h-${date}`).addClass("completed")
    $(`#ip-export-h2h-${date}>.task-name`).text(`Completed Task - Export H2H`)
    $(`#ip-export-h2h-${date}>.task-string`).text(`H2H exported`)
    refreshTab()
}

function errorExportH2HTask(date) {
    $(`#ip-export-h2h-${date}`).attr({ completed: true })
    $(`#ip-export-h2h-${date}`).addClass("error")
    $(`#ip-export-h2h-${date}>.task-name`).text(`Error in Task - Export H2H`)
    $(`#ip-export-h2h-${date}>.task-string`).text(`Error exporting H2H`)
    refreshTab()
}

function createCalculateGlickoTask(date) {
    return `<div class="in-progress-task" id="ip-calculate-glicko-${date}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Calculate Glicko</span>
                <span class="task-string">Calculating Glicko</span>
            </div>`
}

function completeMergedPlayerTask(main, merged) {
    return `<div class="in-progress-task completed" completed="true" id="ip-merge-player-${main.slug}-${merged.slug}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Completed Task - Merge Player</span>
                <span class="task-string">Merged ${merged.name} into ${main.name}</span>
            </div>`
}

function errorMergedPlayerTask(main, merged) {
    return `<div class="in-progress-task error" completed="true" id="ip-merge-player-${main.slug}-${merged.slug}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Error in Task - Merge Player</span>
                <span class="task-string">Error merging ${merged.name} into ${main.name}</span>
            </div>`
}

function completeCalculateGlickoTask(date) {
    $(`#ip-calculate-glicko-${date}`).attr({ completed: true })
    $(`#ip-calculate-glicko-${date}`).addClass("completed")
    $(`#ip-calculate-glicko-${date}>.task-name`).text(`Completed Task - Calculate Glicko`)
    $(`#ip-calculate-glicko-${date}>.task-string`).text(`Glicko ratings updated`)
    refreshTab()
}

function errorCalculateGlickoTask(date) {
    $(`#ip-calculate-glicko-${date}`).attr({ completed: true })
    $(`#ip-calculate-glicko-${date}`).addClass("error")
    $(`#ip-calculate-glicko-${date}>.task-name`).text(`Error in Task - Calculate Glicko`)
    $(`#ip-calculate-glicko-${date}>.task-string`).text(`Error calculating Glicko`)
    refreshTab()
}

function createUpdateConfigTask(date) {
    return `<div class="in-progress-task" id="ip-update-config-${date}">
                <div class="in-progress-task-inner">
                    <span>Click to clear</span>
                </div>
                <span class="task-name">Task - Update Config</span>
                <span class="task-string">Update Config</span>
            </div>`
}

function completeUpdateConfigTask(date) {
    $(`#ip-update-config-${date}`).attr({ completed: true })
    $(`#ip-update-config-${date}`).addClass("completed")
    $(`#ip-update-config-${date}>.task-name`).text(`Completed Task - Update Config`)
    $(`#ip-update-config-${date}>.task-name`).text(`Config Updated`)
    refreshTab()
}

function errorUpdateConfigTask(date) {
    $(`#ip-update-config-${date}`).attr({ completed: true })
    $(`#ip-update-config-${date}`).addClass("error")
    $(`#ip-update-config-${date}>.task-name`).text(`Error in Task - Update Config`)
    $(`#ip-update-config-${date}>.task-name`).text(`Error updating config`)
    refreshTab()
}