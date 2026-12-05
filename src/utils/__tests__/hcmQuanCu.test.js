import { describe, expect, it } from 'vitest'
import { quanCuHcm } from '../hcmQuanCu'

describe('quanCuHcm — quận / huyện TP.HCM trước sáp nhập', () => {
  it('phường mới, tên quận cũ, địa chỉ', () => {
    const q = (px, dc = '', tinh = 'Thành phố Hồ Chí Minh') => quanCuHcm({ px, dc, tinh }).tuyen
    expect(q('Phường Hòa Hưng')).toBe('Quận 10')
    expect(q('Phường Gia Định')).toBe('Quận Bình Thạnh')
    expect(q('Xã Bà Điểm')).toBe('Huyện Hóc Môn')
    expect(q('Phường An Nhơn')).toBe('Quận Gò Vấp')
    expect(q('Xã An Nhơn Tây')).toBe('Huyện Củ Chi')
    expect(q('Quận 3')).toBe('Quận 3')
    expect(q('Quận 9')).toBe('TP Thủ Đức')
    expect(q('Quận Thủ Đức')).toBe('TP Thủ Đức')
    expect(q('Quận Bình Tân ')).toBe('Quận Bình Tân')
    expect(q('Thị Xã Bến Cát')).toBe('Bình Dương (cũ)')
    expect(q('Phường Lái Thiêu')).toBe('Bình Dương (cũ)')
    expect(q('', '45 Lê Lợi, Q.1, TP HCM')).toBe('Quận 1')
    expect(q('', 'Hẻm 3, Q. Bình Thạnh')).toBe('Quận Bình Thạnh')
    expect(q('', '12 Trường Sa, Hồ Chí Minh')).toBe('Chưa rõ quận')
  })
  it('tỉnh khác ghi rõ thì không tra phường trùng tên; Bình Dương ghi theo tỉnh cũ', () => {
    expect(quanCuHcm({ px: 'Phường Long Bình', tinh: 'Tỉnh Đồng Nai' })).toEqual({ tuyen: 'Tỉnh khác', loai: 'khac' })
    expect(quanCuHcm({ px: 'Phường Long Bình', tinh: 'Thành phố Hồ Chí Minh' }).tuyen).toBe('TP Thủ Đức')
    expect(quanCuHcm({ px: '', tinh: 'Tỉnh Bình Dương' })).toEqual({ tuyen: 'Bình Dương (cũ)', loai: 'bd' })
  })
})
