import type { MomarkApi } from '../shared/api'

declare global {
  interface Window {
    momark: MomarkApi
  }
}
