// Dữ liệu mẫu dùng chung cho test lịch sử (không dùng trong code ứng dụng)
import type { Sign } from '../api/types'
import type { HistoryRecord } from './record'

export const sign = (sign_id: number, code: string, level: Sign['level'], bbox: Sign['bbox']): Sign => ({
  sign_id, code, name: code, warning: `Cảnh báo ${code}`, level, level_name: '', confidence: 0.9,
  det_confidence: 0.8, bbox, top5: [],
})
export const validRecord = (over: Partial<HistoryRecord> = {}): HistoryRecord => ({
  v: 1, id: 'a', createdAt: 1_700_000_000_000, fileName: 'anh.jpg', fileSize: 1000, inferenceMs: 900,
  totalSigns: 2, highestLevel: 2,
  signs: [sign(1, 'I.423', 1, [10, 10, 20, 20]), sign(2, 'P.131a', 2, [10, 30, 20, 40])],
  image: { blob: new Blob(['jpg'], { type: 'image/jpeg' }), width: 960, height: 639 },
  ...over,
})
