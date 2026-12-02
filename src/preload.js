const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electron', {
    getAllTournaments: () => ipcRenderer.invoke("getAllTournaments"),
    getAllPlayers: () => ipcRenderer.invoke("getAllPlayers"),
    getTournamentEvents: (slug) => ipcRenderer.invoke("getTournamentEvents", slug),
    addTournament: (id) => ipcRenderer.invoke("addTournament", id),
    tournamentProgress: (id) => ipcRenderer.invoke("tournamentProgress", id),
    addEvents: (ids) => ipcRenderer.invoke("addEvents", ids),
    bulkProgress: (batchId) => ipcRenderer.invoke("bulkProgress", batchId),
    openCsv: () => ipcRenderer.invoke("openCsv"),
    loadTournamentSets: (slug) => ipcRenderer.invoke("loadTournamentSets", slug),
    loadEventSets: (eventId) => ipcRenderer.invoke("loadEventSets", eventId),
    deleteTournament: (slug) => ipcRenderer.invoke("deleteTournament", slug),
    deleteEvent: (eventId) => ipcRenderer.invoke("deleteEvent", eventId),
    exportH2H: (startDate, endDate, yBound, xBound) => ipcRenderer.invoke("exportH2H", startDate, endDate, yBound, xBound),
    mergePlayer: (mainSlug, mergedSlug) => ipcRenderer.invoke("mergePlayer", mainSlug, mergedSlug),
    calculateGlicko: () => ipcRenderer.invoke("calculateGlicko"),
    getConfig: () => ipcRenderer.invoke("getConfig"),
    updateConfig: (data) => ipcRenderer.invoke("updateConfig", data)
})