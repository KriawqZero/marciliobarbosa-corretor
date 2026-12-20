// Executar localmente com DATABASE_URL explícita e fora do navegador.
// Não aceita senhas nem imprime convites no histórico do terminal.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import pg from 'pg'

const [action, role] = process.argv.slice(2)
if (!process.env.DATABASE_URL || !['convite','bloquear','desbloquear'].includes(action) ||
    !['corretor','operacao','atendimento'].includes(role)) {
  throw new Error('Informe DATABASE_URL e use convite, bloquear ou desbloquear com corretor, atendimento ou operacao.')
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
const directory = resolve('backups', 'acessos')
await client.connect()
try {
  await client.query('BEGIN')
  if (action === 'convite') {
    const token = randomBytes(32).toString('base64url')
    const digest = createHash('sha256').update(token).digest('hex')
    const until = new Date(Date.now() + 7 * 86400_000)
    const saved = await client.query(`
      INSERT INTO "LeadAccess" (id, role, "inviteHash", "inviteUntil")
      VALUES ($1,$2,$3,$4)
      ON CONFLICT (role) DO UPDATE SET "inviteHash"=$3, "inviteUntil"=$4
      WHERE "LeadAccess"."userId" IS NULL AND NOT "LeadAccess".disabled
      RETURNING id`, [randomUUID(), role, digest, until.toISOString()])
    if (!saved.rowCount) throw new Error('Acesso já ativado ou bloqueado. Nenhuma alteração.')
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const file = resolve(directory, role + '-' + Date.now() + '.txt')
    const url = process.env.LEAD_SITE_URL || 'https://marciliobarbosacorretor.com.br'
    const expires = until.toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande' })
    const text = [
      'USO PRIVADO  |  ' + (role === 'atendimento' ? 'Triagem · atendimento antes do repasse' : role === 'corretor' ? 'Corretor · dados dos clientes' : 'Operação · somente totais'),
      'Válido até ' + expires + ' no horário de MS ou até o primeiro uso.',
      'Acesse ' + url + '/gestao e selecione “Primeiro acesso com código”.',
      'Crie seu acesso individual. Não compartilhe o arquivo nem use a senha do painel técnico.',
      '', token, '',
    ].join('\n')
    await writeFile(file, text, { flag: 'wx', mode: 0o600 })
    await client.query('COMMIT')
    console.log('Convite privado salvo em', file, 'até', expires)
  } else {
    const changed = await client.query(`UPDATE "LeadAccess" SET disabled=$1, enabled=false,
      "inviteHash"=NULL, "inviteUntil"=NULL WHERE role=$2 RETURNING id`, [action === 'bloquear', role])
    if (!changed.rowCount) throw new Error('Acesso não encontrado.')
    await client.query('DELETE FROM "LeadSession" WHERE "accessId"=$1', [changed.rows[0].id])
    await client.query('COMMIT')
    console.log('Estado atualizado. Sessões revogadas para', role)
  }
} catch (err) {
  await client.query('ROLLBACK')
  throw err
} finally {
  await client.end()
}
