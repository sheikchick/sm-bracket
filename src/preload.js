const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electron', {
    getAllTournaments: () => ipcRenderer.invoke("getAllTournaments"),
    getAllPlayers: () => ipcRenderer.invoke("getAllPlayers"),
    getTournamentEvents: (slug) => ipcRenderer.invoke("getTournamentEvents", slug),
    addTournament: (id) => ipcRenderer.invoke("addTournament", id),
    loadTournamentSets: (slug) => ipcRenderer.invoke("loadTournamentSets", slug)
})