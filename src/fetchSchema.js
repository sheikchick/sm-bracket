// Fetches the start.gg GraphQL schema via introspection and writes it as SDL
// to docs/startgg-schema.graphql. Run with: npm run schema
const fs = require('node:fs')
const path = require('node:path')
const { getIntrospectionQuery, buildClientSchema, printSchema } = require('graphql')
const serverConfig = require('./config.js')
const { startggFetch } = require('./startgg.js')

const OUT = path.join(__dirname, '..', 'docs', 'startgg-schema.graphql')

// startgg.js reads the API key from global.config, which config.js loads from <rootPath>/config.json
global.rootPath = path.join(__dirname, '..')

const main = async () => {
    await serverConfig.read()
    const res = await startggFetch({ query: getIntrospectionQuery({ descriptions: true }) })
    const result = await res.json()
    if (result.errors || !result.data) {
        console.error(result.errors || result)
        process.exit(1)
    }
    const sdl = printSchema(buildClientSchema(result.data))
    fs.mkdirSync(path.dirname(OUT), { recursive: true })
    fs.writeFileSync(OUT, `# start.gg GraphQL schema, fetched ${new Date().toISOString().split('T')[0]} via introspection (npm run schema)\n\n${sdl}\n`, { encoding: 'utf8' })
    console.log(`Wrote ${OUT} (${(Buffer.byteLength(sdl) / 1024).toFixed(1)} KB)`)
}

main()
