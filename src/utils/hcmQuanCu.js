// Quy đổi địa chỉ giao hàng (Xã/Phường sau sáp nhập 07/2025, hoặc tên quận cũ còn ghi trong file / địa chỉ) về
// quận / huyện của TP.HCM TRƯỚC sáp nhập — dùng làm "tuyến" cho đơn giao trực tiếp. TP Thủ Đức để 1 tuyến (gồm Quận 2, 9, Thủ Đức cũ).
// Bình Dương cũ (nay thuộc TP.HCM) gộp 1 tuyến "Bình Dương (cũ)" vì xe kho HCM vẫn giao trực tiếp lên đó.
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

// Phường / xã mới của TP.HCM → quận / huyện cũ (102 đơn vị thuộc TP.HCM cũ)
const PHUONG_MOI = {
  'Quận 1': ['Sài Gòn', 'Tân Định', 'Bến Thành', 'Cầu Ông Lãnh'],
  'Quận 3': ['Bàn Cờ', 'Xuân Hòa', 'Nhiêu Lộc'],
  'Quận 4': ['Xóm Chiếu', 'Khánh Hội', 'Vĩnh Hội'],
  'Quận 5': ['Chợ Quán', 'An Đông', 'Chợ Lớn'],
  'Quận 6': ['Bình Tây', 'Bình Tiên', 'Bình Phú', 'Phú Lâm'],
  'Quận 7': ['Tân Thuận', 'Phú Thuận', 'Tân Mỹ', 'Tân Hưng'],
  'Quận 8': ['Chánh Hưng', 'Phú Định', 'Bình Đông'],
  'Quận 10': ['Diên Hồng', 'Vườn Lài', 'Hòa Hưng'],
  'Quận 11': ['Minh Phụng', 'Bình Thới', 'Hòa Bình', 'Phú Thọ'],
  'Quận 12': ['Đông Hưng Thuận', 'Trung Mỹ Tây', 'Tân Thới Hiệp', 'Thới An', 'An Phú Đông'],
  'Quận Bình Tân': ['An Lạc', 'Bình Tân', 'Tân Tạo', 'Bình Trị Đông', 'Bình Hưng Hòa'],
  'Quận Bình Thạnh': ['Gia Định', 'Bình Thạnh', 'Bình Lợi Trung', 'Thạnh Mỹ Tây', 'Bình Quới'],
  'Quận Gò Vấp': ['Hạnh Thông', 'An Nhơn', 'Gò Vấp', 'An Hội Đông', 'Thông Tây Hội', 'An Hội Tây'],
  'Quận Phú Nhuận': ['Đức Nhuận', 'Cầu Kiệu', 'Phú Nhuận'],
  'Quận Tân Bình': ['Tân Sơn Hòa', 'Tân Sơn Nhất', 'Tân Hòa', 'Bảy Hiền', 'Tân Bình', 'Tân Sơn'],
  'Quận Tân Phú': ['Tây Thạnh', 'Tân Sơn Nhì', 'Phú Thọ Hòa', 'Tân Phú', 'Phú Thạnh'],
  'TP Thủ Đức': ['Hiệp Bình', 'Thủ Đức', 'Tam Bình', 'Linh Xuân', 'Tăng Nhơn Phú', 'Long Bình', 'Long Phước', 'Long Trường', 'Cát Lái', 'Bình Trưng', 'Phước Long', 'An Khánh'],
  'Huyện Bình Chánh': ['Vĩnh Lộc', 'Tân Vĩnh Lộc', 'Bình Lợi', 'Tân Nhựt', 'Bình Chánh', 'Hưng Long', 'Bình Hưng'],
  'Huyện Hóc Môn': ['Hóc Môn', 'Bà Điểm', 'Xuân Thới Sơn', 'Đông Thạnh'],
  'Huyện Củ Chi': ['Củ Chi', 'Tân An Hội', 'Thái Mỹ', 'An Nhơn Tây', 'Nhuận Đức', 'Phú Hòa Đông', 'Bình Mỹ'],
  'Huyện Nhà Bè': ['Nhà Bè', 'Hiệp Phước'],
  'Huyện Cần Giờ': ['Cần Giờ', 'Bình Khánh', 'An Thới Đông', 'Thạnh An'],
  'Bình Dương (cũ)': ['Thủ Dầu Một', 'Phú Lợi', 'Chánh Hiệp', 'Bình Dương', 'Phú An', 'Hòa Lợi', 'Thới Hòa', 'Tây Nam', 'Long Nguyên', 'Bến Cát', 'Chánh Phú Hòa',
    'Vĩnh Tân', 'Bình Cơ', 'Tân Uyên', 'Tân Hiệp', 'Tân Khánh', 'Thuận An', 'Thuận Giao', 'Bình Hòa', 'Lái Thiêu', 'An Phú', 'Dĩ An', 'Đông Hòa', 'Tân Đông Hiệp',
    'Bắc Tân Uyên', 'Thường Tân', 'Phú Giáo', 'Phước Thành', 'Phước Hòa', 'An Long', 'Trừ Văn Thố', 'Bàu Bàng', 'Minh Thạnh', 'Long Hòa', 'Dầu Tiếng', 'Thanh An'],
}
const BY_PHUONG = new Map(Object.entries(PHUONG_MOI).flatMap(([q, ps]) => ps.map(p => [fold(p), q])))

// Tên quận / huyện cũ còn ghi trong file hoặc địa chỉ (vd "Quận 3", "Q.Bình Thạnh", "Quận 9", "Thị xã Bến Cát")
const QUAN_CU = [
  [/^(?:quan|q\.?)\s*(1|3|4|5|6|7|8|10|11|12)$/, m => `Quận ${m[1]}`],
  [/^(?:quan|q\.?)\s*(2|9)$|^(?:quan |tp |thanh pho )?thu duc$/, () => 'TP Thủ Đức'],
  ...['Bình Tân', 'Bình Thạnh', 'Gò Vấp', 'Phú Nhuận', 'Tân Bình', 'Tân Phú'].map(n => [new RegExp(`^(?:quan |q\\.? ?)?${fold(n)}$`), () => `Quận ${n}`]),
  ...['Bình Chánh', 'Hóc Môn', 'Củ Chi', 'Nhà Bè', 'Cần Giờ'].map(n => [new RegExp(`^(?:huyen |h\\.? ?)?${fold(n)}$`), () => `Huyện ${n}`]),
  [/^(?:thanh pho |thi xa |huyen |tp\.? ?|tx\.? ?)?(?:thu dau mot|di an|thuan an|ben cat|tan uyen|bac tan uyen|phu giao|bau bang|dau tieng)$/, () => 'Bình Dương (cũ)'],
]
const fromQuanCu = s => {
  const f = fold(s)
  for (const [re, fn] of QUAN_CU) { const m = f.match(re); if (m) return fn(m) }
  return ''
}
const stripPrefix = s => fold(s).replace(/^(phuong|xa|thi tran|p\.|x\.)\s*/, '')

// Trong địa chỉ: tìm "Quận 3", "Q.3", "Q3", "Quận Bình Thạnh", "Huyện Củ Chi", "TP Thủ Đức"…
const ADDR_RE = /(?:^|[\s,.-])(?:quan|q\.?)\s*(\d{1,2})(?=$|[\s,.])|(?:quan|huyen|tp|thanh pho|tx|thi xa|q\.|h\.)\s*(binh tan|binh thanh|go vap|phu nhuan|tan binh|tan phu|thu duc|binh chanh|hoc mon|cu chi|nha be|can gio|di an|thuan an|thu dau mot|ben cat|tan uyen)/g
function fromAddress(dc) {
  const f = fold(dc)
  let last = ''
  for (const m of f.matchAll(ADDR_RE)) last = fromQuanCu(m[1] ? `quan ${m[1]}` : m[2]) || last
  return last
}

// Địa chỉ ghi rõ TP.HCM ("Thành phố Hồ Chí Minh", "TP.HCM", "HCM") — căn cứ chính để biết đơn ở HCM, ưu tiên hơn cột Tỉnh / Xã-Phường
// (2 cột này nhập sai khá nhiều: vd địa chỉ Thủ Đức nhưng cột Tỉnh ghi Vĩnh Long, Hà Nội)
const HCM_RE = /ho chi minh|(?:^|[^a-z])hcm(?![a-z])|tphcm/
// Tên tỉnh / thành khác — chỉ dò ở đoạn cuối địa chỉ (bỏ chữ Việt Nam) và chỉ khi cột Tỉnh trống (tên tỉnh trùng tên đường, vd đường "Đồng Nai" ở Quận 10)
const TINH_KHAC_RE = new RegExp(`(?:^|[\\s,.-])(?:${[
  'ha noi', 'hai phong', 'da nang', 'can tho', 'dong nai', 'dong thap', 'tien giang', 'vinh long', 'lam dong', 'binh thuan', 'an giang', 'tay ninh',
  'binh phuoc', 'khanh hoa', 'soc trang', 'long an', 'ben tre', 'ba ria', 'vung tau', 'ca mau', 'bac lieu', 'kien giang', 'hau giang', 'tra vinh',
  'gia lai', 'dak lak', 'dak nong', 'ninh thuan', 'binh dinh', 'quang ngai', 'quang nam', 'quang tri', 'quang binh', 'ha tinh', 'nghe an', 'thanh hoa',
  'ninh binh', 'nam dinh', 'thai binh', 'hai duong', 'hung yen', 'bac ninh', 'quang ninh', 'lang son', 'cao bang', 'lao cai', 'yen bai', 'phu tho',
  'thai nguyen', 'bac giang', 'son la', 'dien bien', 'lai chau', 'hoa binh', 'ha nam', 'vinh phuc', 'ha giang', 'tuyen quang', 'kon tum', 'phu yen',
].join('|')})(?=$|[\\s,.])`)

// Địa chỉ không ghi "quận" / "huyện" mà chỉ ghi tên phường hoặc tên quận trơ trọi ("…, Xuân Thới Thượng, Hóc Môn", "…, P11, Tân Bình",
// "…, Phường Hòa Hưng, …"): dò từng đoạn địa chỉ từ cuối lên, khớp tên phường mới hoặc tên quận / huyện cũ.
function fromWards(dc) {
  const segs = String(dc || '').split(/[,;]/).map(x => x.trim()).filter(Boolean).reverse()
  for (const seg of segs) {
    const q = BY_PHUONG.get(stripPrefix(seg)) || fromQuanCu(seg)
    if (q) return q
  }
  return ''
}

// { px: Xã/Phường, dc: địa chỉ, tinh: Tỉnh/Thành phố } → { tuyen, loai: 'hcm' | 'bd' | 'khac' | 'chuaRo' }
// Căn cứ chính là địa chỉ nhận hàng: ghi HCM thì là đơn HCM (quy đổi phường mới về quận cũ), không ghi HCM mà thuộc tỉnh khác thì 'khac'.
export function quanCuHcm({ px = '', dc = '', tinh = '' } = {}) {
  const ft = fold(tinh)
  const fdc = fold(dc)
  const tinhHcm = /ho chi minh|hcm/.test(ft)
  if (!HCM_RE.test(fdc)) {
    // tỉnh khác ghi rõ thì không tra phường (trùng tên, vd Phường Long Bình ở Đồng Nai); Bình Dương ghi theo tỉnh cũ vẫn là tuyến Bình Dương
    if (/binh duong/.test(ft) || /(?:^|[\s,.-])binh duong(?=$|[\s,.])/.test(fdc)) return { tuyen: 'Bình Dương (cũ)', loai: 'bd' }
    if (ft && !tinhHcm) return { tuyen: 'Tỉnh khác', loai: 'khac' }
    if (!ft && !fromAddress(dc)) {
      const tail = fdc.split(/[,;]/).map(x => x.trim()).filter(x => x && !/^(viet ?nam|vn)$/.test(x)).pop() || ''
      if (TINH_KHAC_RE.test(tail)) return { tuyen: 'Tỉnh khác', loai: 'khac' }
    }
  }
  // cột Xã/Phường chỉ đáng tin khi cột Tỉnh là HCM hoặc trống; địa chỉ HCM mà cột Tỉnh ghi tỉnh khác thì bỏ qua cột Xã/Phường
  const pxOk = tinhHcm || !ft
  const q = (pxOk && (BY_PHUONG.get(stripPrefix(px)) || fromQuanCu(px))) || fromAddress(dc) || fromWards(dc)
  if (q) return { tuyen: q, loai: q === 'Bình Dương (cũ)' ? 'bd' : 'hcm' }
  return { tuyen: 'Chưa rõ quận', loai: 'chuaRo' }
}

// Khu vực để hàng ở kho (theo biển dán trong kho) — gộp các quận cũ thành 1 tuyến cho gọn bảng "Đơn theo tuyến giao".
// Tuyến 6 (Gò Vấp, Tân Bình, Quận 12, Hóc Môn, Củ Chi) do người vận hành chốt. Cần Giờ và Bình Dương cũ không giao thường xuyên (chỉ lắc nhắc
// vài điểm giáp HCM) nên không thuộc khu vực nào: giữ dòng riêng, ít đơn thì tự gộp vào "Tuyến khác".
// Tên quận phải đúng giá trị `tuyen` quanCuHcm trả về; Quận 2, 9 và Thủ Đức đã gộp sẵn thành "TP Thủ Đức".
export const KHU_VUC_HCM = [
  { ten: 'Quận 1, 3, Phú Nhuận', quan: ['Quận 1', 'Quận 3', 'Quận Phú Nhuận'] },
  { ten: 'Bình Thạnh, Thủ Đức, Quận 2, 9', quan: ['Quận Bình Thạnh', 'TP Thủ Đức'] },
  { ten: 'Tân Phú, Bình Tân, Quận 6', quan: ['Quận Tân Phú', 'Quận Bình Tân', 'Quận 6'] },
  { ten: 'Bình Chánh, Quận 4, 7, 8, Nhà Bè', quan: ['Huyện Bình Chánh', 'Quận 4', 'Quận 7', 'Quận 8', 'Huyện Nhà Bè'] },
  { ten: 'Quận 11, 5, 10', quan: ['Quận 11', 'Quận 5', 'Quận 10'] },
  { ten: 'Gò Vấp, Tân Bình, Quận 12, Hóc Môn, Củ Chi', quan: ['Quận Gò Vấp', 'Quận Tân Bình', 'Quận 12', 'Huyện Hóc Môn', 'Huyện Củ Chi'] },
]
const KHU_VUC_THEO_QUAN = new Map(KHU_VUC_HCM.flatMap(k => k.quan.map(q => [q, k.ten])))
// Tên khu vực chứa quận / huyện này, '' nếu quận chưa nằm trong khu vực nào
export const khuVucCuaQuan = tuyen => KHU_VUC_THEO_QUAN.get(tuyen) || ''
