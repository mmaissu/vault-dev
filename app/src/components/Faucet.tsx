import { useState } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import { LAMPORTS_PER_SOL } from '@solana/web3.js'
import { explorerTx } from '../vault'

// Веб-кран: запасной вариант, если devnet отказывает в airdrop
const WEB_FAUCET = 'https://faucet.solana.com'

type FaucetState =
  | { status: 'idle' }
  | { status: 'pending' }
  | { status: 'ok'; sig: string }
  | { status: 'error'; message: string; limited: boolean }

type Props = {
  onSuccess: () => void | Promise<void> // сюда App.tsx передаёт refresh: обновить балансы после airdrop
}

// Превращает техническую ошибку RPC в понятное сообщение
const explainError = (e: unknown): { message: string; limited: boolean } => {
  const raw = e instanceof Error ? e.message : String(e)
  const text = raw.toLowerCase()
  // devnet отвечает 429 (лимит), 410 (кран закрыт) или текстом про airdrop
  if (
    text.includes('429') ||
    text.includes('410') ||
    text.includes('faucet is closed') ||
    text.includes('too many requests') ||
    text.includes('limit') ||
    text.includes('airdrop')
  ) {
    return {
      limited: true,
      message:
        'Кран devnet сейчас закрыт или перегружен. Получите SOL на сайте крана: вставьте адрес кошелька и нажмите Confirm Airdrop, затем вернитесь и нажмите «↻ Обновить».',
    }
  }
  if (text.includes('block height exceeded') || text.includes('timed out')) {
    return {
      limited: false,
      message: 'Сеть не подтвердила транзакцию вовремя. Нажмите «Обновить» через минуту: если SOL не пришёл, попробуйте ещё раз.',
    }
  }
  return { limited: false, message: `Не удалось получить SOL: ${raw}` }
}

export default function Faucet({ onSuccess }: Props) {
  const { connection } = useConnection()
  const { publicKey } = useWallet()
  const [state, setState] = useState<FaucetState>({ status: 'idle' })
  const pending = state.status === 'pending'

  const requestSol = async () => {
    if (!publicKey || pending) return
    setState({ status: 'pending' })
    try {
      // 1. Просим devnet прислать 1 SOL (в сети считают в lamports: 1 SOL = 1 000 000 000)
      const sig = await connection.requestAirdrop(publicKey, 1 * LAMPORTS_PER_SOL)
      // 2. Ждём, пока сеть подтвердит транзакцию
      const latest = await connection.getLatestBlockhash()
      await connection.confirmTransaction(
        { signature: sig, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
        'confirmed',
      )
      // 3. Показываем успех и просим страницу перечитать балансы
      setState({ status: 'ok', sig })
      await onSuccess()
    } catch (e) {
      setState({ status: 'error', ...explainError(e) })
    }
  }

  return (
    <div style={{ marginTop: 16 }}>
      <button className="secondary" onClick={requestSol} disabled={!publicKey || pending}>
        Получить 1 тестовый SOL
      </button>

      {state.status === 'pending' && (
        <p className="muted loading" role="status">
          <span className="spinner" aria-hidden="true"></span>Ждём подтверждения сети…
        </p>
      )}

      {state.status === 'ok' && (
        <div className="tx tx-ok" style={{ marginTop: 12, marginBottom: 0 }}>
          ✅ 1 SOL получен.{' '}
          <a href={explorerTx(state.sig)} target="_blank" rel="noreferrer">
            Открыть в Explorer
          </a>
        </div>
      )}

      {state.status === 'error' && (
        <div className="tx tx-error" style={{ marginTop: 12, marginBottom: 0 }}>
          ❌ {state.message}
          {state.limited && (
            <>
              {' '}
              <a href={WEB_FAUCET} target="_blank" rel="noreferrer">
                faucet.solana.com
              </a>
            </>
          )}
        </div>
      )}
    </div>
  )
}