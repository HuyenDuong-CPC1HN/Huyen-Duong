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

  // Địa chỉ nhận hàng là căn cứ chính (cột Tỉnh / Xã-Phường hay ghi sai hoặc để trống)
  it('địa chỉ HCM chỉ ghi tên phường / quận trơ trọi, cột Xã/Phường trống → tra theo địa chỉ', () => {
    const q = (dc, tinh = 'Thành phố Hồ Chí Minh', px = '') => quanCuHcm({ px, dc, tinh }).tuyen
    expect(q('07 Phạm Văn Sáng, Xuân Thới Thượng, Hóc Môn')).toBe('Huyện Hóc Môn')
    expect(q('49 Phạm Phú Thứ, P11, Tân Bình')).toBe('Quận Tân Bình')
    expect(q('21-23 Đồng Nai, Phường Hoà Hưng, Thành Phố Hồ Chí Minh', '')).toBe('Quận 10') // đường tên "Đồng Nai" không làm lệch sang Đồng Nai
    expect(q('201B Nguyễn Chí Thanh, Phường chợ Lớn, TP Hồ Chí Minh', '')).toBe('Quận 5')
    expect(q('212D Tam Bình, Phường Tam Bình, Thủ Đức')).toBe('TP Thủ Đức')
    expect(q('Thành phố Hồ Chí Minh')).toBe('Chưa rõ quận')
    expect(q('15 Nguyễn Lương Bằng')).toBe('Chưa rõ quận')
  })
  it('cột Tỉnh / Xã-Phường ghi sai nhưng địa chỉ là HCM → đơn HCM theo địa chỉ', () => {
    expect(quanCuHcm({ px: '', tinh: 'Tỉnh Vĩnh Long', dc: '31 Hữu Nghị, Bình Thọ, Thủ Đức, Thành phố Hồ Chí Minh, Vietnam' })).toEqual({ tuyen: 'TP Thủ Đức', loai: 'hcm' })
    expect(quanCuHcm({ px: 'Xã Thường Tín', tinh: 'Thành phố Hà Nội', dc: 'Phường Tân Sơn Nhì, Thành phố Hồ Chí Minh' }).tuyen).toBe('Quận Tân Phú')
    expect(quanCuHcm({ px: 'Phường Nghĩa Đô', tinh: 'Thành phố Hà Nội', dc: 'Chung cư Diamond Alnata, phường Sơn Kỳ, Quận Tân Phú, HCM' }).tuyen).toBe('Quận Tân Phú')
  })
  it('địa chỉ ngoài HCM → tỉnh khác (kể cả cột Tỉnh trống); chỉ dò tên tỉnh ở đoạn cuối địa chỉ', () => {
    const khac = { tuyen: 'Tỉnh khác', loai: 'khac' }
    expect(quanCuHcm({ tinh: '', dc: 'Lô đất số 4 đường số 93, Xã Vĩnh Thái, Thành phố Nha Trang, Tỉnh Khánh Hòa' })).toEqual(khac)
    expect(quanCuHcm({ tinh: 'Tỉnh Đồng Nai', px: 'Phường Long Bình', dc: '47/19A Điều Xiển, KP 5B, Tân Biên, Biên Hòa, Đồng Nai' })).toEqual(khac)
    expect(quanCuHcm({ tinh: '', dc: '21-23 Đồng Nai, Phường Hoà Hưng' }).loai).not.toBe('khac') // "Đồng Nai" là tên đường, không ở đoạn cuối
  })
})
