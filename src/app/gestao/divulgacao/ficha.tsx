import Image from 'next/image'
import { useState, type FormEvent } from 'react'
import { channels, portals, type Channel, type Listing } from '@/lib/divulgacao'
import { formatArea, formatPrice } from '@/lib/format'
import { cn } from '@/lib/utils'
import { botao, destaque } from '../pedido'
import { campo, destinos, Estado, horario, identidade, painel, rotulo, titulo, type Salvar } from './comum'
import { Materiais } from './materiais'

type Props = { item: Listing, corretor: boolean, salvar: Salvar }

const marcacao = 'size-5 shrink-0 accent-azul-escuro'

function Aprovacao({ item, salvar }: Omit<Props, 'corretor'>) {
  const [escolha, setEscolha] = useState(item.selected)

  function escolher(canal: Channel) {
    setEscolha(atual => atual.includes(canal) ? atual.filter(c => c !== canal) : [...atual, canal])
  }

  function aprovar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const dados = new FormData(event.currentTarget)
    if (!escolha.length) return
    const release = dados.has('release')
    if (release && !window.confirm('Liberar a ficha nos canais escolhidos? A seleção do site e o XML do CRECI poderão mudar imediatamente.')) return
    void salvar({
      action: 'aprovar', ...identidade(item), channels: escolha, release,
      days: Number(dados.get('days')), cep: dados.get('cep'), financing: dados.get('financing'),
      usefulArea: dados.get('usefulArea') ? Number(dados.get('usefulArea')) : null,
      authorized: dados.has('authorized'), checked: dados.has('checked'),
    }, release ? `Autorização de ${item.code} registrada. Confira as pendências por canal.` : `Simulação de ${item.code} registrada.`)
  }

  return (
    <form onSubmit={aprovar} className="space-y-4 border-t border-cinza-200 pt-4">
      <h3 className={titulo}>{item.state === 'aprovado' ? 'Revisar aprovação' : 'Aprovação do corretor'}</h3>
      <fieldset className="min-w-0">
        <legend className="mb-2 font-semibold text-azul-escuro">Canais autorizados</legend>
        <div className="grid gap-x-3 sm:grid-cols-2">
          {destinos.map(canal => (
            <label key={canal} className="flex min-h-11 cursor-pointer items-center gap-2 py-1">
              <input type="checkbox" className={marcacao} checked={escolha.includes(canal)} onChange={() => escolher(canal)} />
              {channels[canal]}
            </label>
          ))}
        </div>
        {!escolha.length && <p className="mt-1 text-xs text-slate-600">Selecione ao menos um canal.</p>}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={rotulo}>
          CEP do imóvel
          <input name="cep" className={campo} defaultValue={item.cep} inputMode="numeric" pattern="[0-9]{5}-?[0-9]{3}"
            maxLength={9} placeholder="Opcional" autoComplete="off" title="Use oito dígitos, com ou sem hífen" />
        </label>
        <label className={rotulo}>
          Área útil em m²
          <input name="usefulArea" className={campo} type="number" min={0.01} step="any"
            defaultValue={item.usefulArea ?? ''} inputMode="decimal" placeholder="Opcional" />
        </label>
        <label className={rotulo}>
          Financiamento
          <select name="financing" className={campo} defaultValue={item.financing}>
            <option value="desconhecido">Sem confirmação</option>
            <option value="sim">Aceita</option>
            <option value="nao">Não aceita</option>
          </select>
        </label>
        <label className={rotulo}>
          Validade em dias
          <input name="days" className={campo} type="number" min={1} max={30} required inputMode="numeric" placeholder="1 a 30" />
        </label>
      </div>
      <p className="text-xs leading-relaxed text-slate-600">
        Informe apenas dados confirmados. O prazo começa agora e deve terminar até o vencimento da autorização escrita.
        Ao salvar, a nova seleção substitui a anterior e o sistema confere os portais de novo.
      </p>
      <label className="flex cursor-pointer items-start gap-2">
        <input type="checkbox" className={marcacao} name="authorized" required />
        Tenho autorização escrita para divulgar nestes canais durante o prazo informado.
      </label>
      <label className="flex cursor-pointer items-start gap-2">
        <input type="checkbox" className={marcacao} name="checked" required />
        Conferi disponibilidade, preço, condições, fotos, textos e alertas desta ficha.
      </label>
      {item.siteVisible && (
        <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-amber-50 p-3 text-amber-950">
          <input type="checkbox" className={marcacao} name="release" defaultChecked={item.approvedForRelease} />
          Liberar para divulgação real. A Página usa a seleção pública do site e o CRECI recebe os imóveis elegíveis pela integração. Os demais canais são simulações.
        </label>
      )}
      <button className={destaque} type="submit" disabled={!escolha.length}>Registrar aprovação</button>
    </form>
  )
}

function SeletorFotos({ item, salvar }: Omit<Props, 'corretor'>) {
  // O índice enviado é o da lista original, mesmo se alguma posição estiver vazia.
  const opcoes = (item.photoOptions ?? []).map((src, index) => ({ src, index })).filter(foto => foto.src)
  const iniciais = (item.photos ?? []).filter(Boolean).map(src => item.photoOptions.indexOf(src)).filter(index => index >= 0)
  const [selecao, setSelecao] = useState(iniciais)
  const [pagina, setPagina] = useState(0)
  const paginas = Math.ceil(opcoes.length / 6)
  const mudou = selecao.length !== iniciais.length || selecao.some((index, i) => index !== iniciais[i])

  function gravar() {
    if (item.state === 'aprovado' && !window.confirm('Alterar as fotos cancela a aprovação atual. Deseja salvar e revisar a nova seleção?')) return
    void salvar({ action: 'fotos', ...identidade(item), indexes: selecao },
      'Fotos da divulgação atualizadas. Confira a seleção antes de aprovar.')
  }

  return (
    <div className="space-y-3">
      <p>Escolha de uma a seis fotos na ordem desejada. A primeira será a capa da divulgação. Toque de novo para desmarcar.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong aria-live="polite">{selecao.length} de 6 selecionadas</strong>
        <button type="button" className={botao} disabled={!selecao.length} onClick={() => setSelecao([])}>Limpar seleção</button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {opcoes.slice(pagina * 6, pagina * 6 + 6).map(({ src, index }) => {
          const ordem = selecao.indexOf(index)
          const marcada = ordem >= 0
          return (
            <button key={index} type="button" aria-pressed={marcada} disabled={!marcada && selecao.length >= 6}
              className={cn('cursor-pointer overflow-hidden rounded-lg border-2 text-xs font-semibold disabled:cursor-default',
                marcada ? 'border-azul-escuro bg-azul-escuro text-white' : 'border-cinza-200 bg-white text-azul-escuro')}
              onClick={() => setSelecao(marcada ? selecao.filter(i => i !== index) : [...selecao, index])}>
              <Image unoptimized loading="lazy" width={320} height={240} src={src}
                className="aspect-[4/3] w-full bg-slate-100 object-contain" alt="" />
              <span className="block py-2">
                Foto {index + 1}{ordem === 0 ? ' · Capa' : marcada ? ` · ${ordem + 1}ª` : ''}
              </span>
            </button>
          )
        })}
      </div>
      {paginas > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={botao} disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span aria-live="polite">{pagina + 1} de {paginas}</span>
          <button type="button" className={botao} disabled={pagina + 1 >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima</button>
        </div>
      )}
      <button type="button" className={destaque} disabled={!mudou || !selecao.length || selecao.length > 6} onClick={gravar}>
        Salvar seleção de fotos
      </button>
      <p className="text-xs text-slate-600">Salve as fotos antes de aprovar ou feche a seleção para descartar as alterações. A galeria do site continua igual.</p>
    </div>
  )
}

function Revisao({ item, corretor, salvar }: Props) {
  const [foto, setFoto] = useState<number | null>(null)
  const [editandoFotos, setEditandoFotos] = useState(false)
  const [erros, setErros] = useState<string[]>([])
  const [tentativa, setTentativa] = useState(0)
  const fotos = (item.photos ?? []).filter(Boolean)
  const podeEscolher = corretor && item.photoOptions?.some(Boolean)
  const pausa = item.state === 'pausado'
  const problemas = portals.filter(canal => item.portalIssues[canal].length > 0)

  function alterarPausa() {
    if (!pausa && !window.confirm('Pausar a divulgação e cancelar a aprovação atual? Para retomar, será preciso revisar novamente.')) return
    void salvar({ ...identidade(item), action: pausa ? 'restaurar' : 'pausar' },
      pausa ? 'Ficha devolvida à revisão.' : 'Divulgação pausada na central. Confira as baixas pendentes.')
  }

  return (
    <div className="space-y-4">
      {!!item.blockers.length && (
        <div className="rounded-lg bg-red-50 p-3 text-vermelho">
          <strong>Antes de aprovar, corrija o cadastro</strong>
          <ul className="mt-1 list-disc pl-5">{item.blockers.map((text, i) => <li key={i}>{text}</li>)}</ul>
        </div>
      )}
      {!!item.warnings.length && (
        <div className="rounded-lg bg-amber-50 p-3 text-amber-900">
          <strong>Confira com o proprietário</strong>
          <ul className="mt-1 list-disc pl-5">{item.warnings.map((text, i) => <li key={i}>{text}</li>)}</ul>
        </div>
      )}
      <div>
        <h3 className={titulo}>Dados da ficha</h3>
        <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ['Área total', item.totalArea ? formatArea(item.totalArea) : null],
            ['Área construída', item.builtArea ? formatArea(item.builtArea) : null],
            ['Tipo', item.type], ['Quartos', item.bedrooms], ['Banheiros', item.bathrooms], ['Vagas', item.parkingSpaces],
          ].map(([label, value]) => (
            <div key={label} className="border-t border-cinza-200 pt-2">
              <dt className="text-xs text-slate-600">{label}</dt>
              <dd className="font-semibold text-azul-escuro">{value ?? '—'}</dd>
            </div>
          ))}
        </dl>
        {item.details && <p className="mt-3 max-h-60 overflow-auto whitespace-pre-line leading-relaxed text-slate-700">{item.details}</p>}
      </div>
      {(!!fotos.length || podeEscolher) && (
        <div>
          <h3 className={titulo}>Fotos da seleção</h3>
          <p className="mt-1 text-slate-600">Confira se há cartazes com valores antigos, documentos ou dados pessoais. Retire essas fotos da seleção.</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {fotos.map((src, index) => (
              <button type="button" key={src} onClick={() => setFoto(foto === index ? null : index)}
                aria-expanded={foto === index} aria-label={`${foto === index ? 'Reduzir' : 'Ampliar'} foto ${index + 1}`}
                className={cn('overflow-hidden rounded-lg bg-slate-100', foto === index ? 'col-span-full cursor-zoom-out' : 'cursor-zoom-in')}>
                <Image key={tentativa} unoptimized width={640} height={480} src={src} alt={`Foto ${index + 1} de ${item.code}`}
                  onError={() => setErros(atual => atual.includes(src) ? atual : [...atual, src])}
                  onLoad={() => setErros(atual => atual.length ? atual.filter(url => url !== src) : atual)}
                  className={foto === index ? 'max-h-[65vh] w-full object-contain' : 'aspect-[4/3] w-full object-contain'} />
              </button>
            ))}
          </div>
          {!!erros.length && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p role="alert" className="text-vermelho">Falha ao carregar as fotos. Confira antes de aprovar.</p>
              <button type="button" className={botao} onClick={() => setTentativa(atual => atual + 1)}>Recarregar fotos</button>
            </div>
          )}
          {podeEscolher && (
            <details className="mt-3 rounded-lg border border-cinza-200 px-3 open:pb-3"
              onToggle={event => setEditandoFotos(event.currentTarget.open)}>
              <summary className="cursor-pointer py-3 font-semibold text-azul-escuro">Alterar seleção de fotos</summary>
              {editandoFotos && <SeletorFotos item={item} salvar={salvar} />}
            </details>
          )}
        </div>
      )}
      {!!problemas.length && (
        <div className="rounded-lg bg-slate-50 p-3 text-slate-700">
          <strong>Pendências específicas dos portais</strong>
          <p className="mt-1 text-xs">Cada pendência impede somente a inclusão no XML daquele destino.</p>
          {problemas.map(canal => (
            <p key={canal} className="mt-2"><strong>{channels[canal]}</strong> · {item.portalIssues[canal].join(' ')}</p>
          ))}
        </div>
      )}
      {!corretor ? <p className="text-slate-600">Só o corretor pode aprovar ou pausar a divulgação.</p> : (
        <>
          {!pausa && item.state !== 'indisponivel' && !item.blockers.length && (
            <fieldset disabled={!!erros.length || editandoFotos} className="min-w-0">
              <Aprovacao item={item} salvar={salvar} />
            </fieldset>
          )}
          <button type="button" className={botao} onClick={alterarPausa}>
            {pausa ? 'Voltar à revisão' : 'Pausar divulgação'}
          </button>
        </>
      )}
    </div>
  )
}

export function Ficha({ item, corretor, salvar }: Props) {
  const [aba, setAba] = useState('Revisão')
  const vigente = item.state === 'aprovado'
  return (
    <article className={cn(painel, 'space-y-4 text-sm [overflow-wrap:anywhere]')}>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-azul-medio">{item.code}</span>
          <Estado item={item} />
        </div>
        <h2 className="mt-2 text-xl font-bold text-azul-escuro sm:text-2xl">{item.title}</h2>
        <p className="mt-1 text-slate-700">{[item.neighborhood, item.city].filter(Boolean).join(' · ')}</p>
        <p className="mt-2 text-lg font-semibold text-azul-escuro">
          {formatPrice(item.price)} <span className="text-sm font-normal">· {item.purpose}</span>
        </p>
        <p className="mt-1 text-xs text-slate-600">Cadastro {{ disponivel: 'disponível', reservado: 'reservado', vendido: 'vendido', alugado: 'alugado' }[item.status]} · {item.siteVisible ? 'Visível no site' : 'Fora do site'}</p>
      </div>
      {item.expiresAt && (vigente || item.state === 'expirado') && (
        <div className={cn('rounded-lg p-3', item.reminder || !vigente ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-verde')}>
          <p className="mb-1 font-semibold">{item.approvedForRelease ? 'Autorizado para divulgação' : 'Sem liberação real'}</p>
          <strong>{vigente ? 'Aprovação válida até' : 'Aprovação vencida em'} {horario(item.expiresAt)} (MS)</strong>
          <p>{item.selected.map(c => channels[c]).join(' · ')}</p>
          {item.reminder && <p className="mt-2">Reconfirme as condições antes do vencimento.</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-4 border-b border-cinza-200" role="group" aria-label="Detalhes da ficha">
        {['Revisão', 'Materiais', 'Histórico'].map(label => (
          <button key={label} onClick={() => setAba(label)} aria-pressed={aba === label}
            className={cn('min-h-11 cursor-pointer border-b-2 font-semibold', aba === label
              ? 'border-dourado text-azul-escuro' : 'border-transparent text-slate-600 hover:text-azul-medio')}>
            {label}
          </button>
        ))}
      </div>
      <div hidden={aba !== 'Revisão'}>
        <Revisao key={`${item.version}-${item.revision}-${item.state}`} item={item} corretor={corretor} salvar={salvar} />
      </div>
      {aba === 'Materiais' && <Materiais key={`${item.version}-${item.revision}-${item.state}`} item={item} corretor={corretor} salvar={salvar} />}
      {aba === 'Histórico' && (
        <div>
          {!item.history.length && <p className="text-slate-600">Esta ficha ainda não tem registros.</p>}
          <ol className="divide-y divide-cinza-200">
            {item.history.map((event, index) => (
              <li key={index} className="py-3">
                <time className="text-xs text-slate-600" dateTime={event.createdAt}>{horario(event.createdAt)} (MS)</time>
                <p className="mt-1">{event.label}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </article>
  )
}
