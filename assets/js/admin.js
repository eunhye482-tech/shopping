// 루시 관리자 페이지
import { sb, renderChrome, requireLogin, esc, won, toast, CATEGORIES } from './lib.js';

const session = await requireLogin();
await renderChrome();
const { data: me } = await sb.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
if (me?.role !== 'admin') { document.getElementById('denied').hidden = false; throw new Error('not admin'); }
document.getElementById('adm').hidden = false;

const body = document.getElementById('body');
const $ = (id) => document.getElementById(id);
const val = (id) => ($(id)?.value ?? '').trim();
const num = (id, fallback = null) => { const v = val(id); return v === '' ? fallback : Math.max(0, Math.round(Number(v))); };
const date = (d) => (d ? new Date(d).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const toLocalInput = (d) => (d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);

const P_STATUS = { draft: '임시저장', active: '판매중', soldout: '품절', hidden: '숨김' };
const O_STATUS = { pending: '결제 대기', paid: '결제 완료', preparing: '배송 준비중', shipped: '배송중', delivered: '배송 완료', cancel_requested: '취소 요청', cancelled: '주문 취소', return_requested: '반품 요청', returned: '반품 완료', refunded: '환불 완료', failed: '결제 실패' };
const NOTICE = [['material', '제품 소재', '예: 면 80%, 폴리에스터 20%'], ['color', '색상', '예: 크림, 올리브'], ['size', '치수', '예: S, M, L (사이즈표 참고)'], ['maker', '제조자(수입자)', ''], ['country', '제조국', '예: 대한민국'], ['care', '세탁 방법 및 주의사항', '예: 찬물 손세탁, 건조기 사용 금지'], ['made', '제조연월', '예: 2026년 11월'], ['warranty', '품질보증기준', '예: 관련 법 및 소비자분쟁해결기준에 따름'], ['as', 'A/S 책임자와 전화번호', '예: 루시 고객센터 010-0000-0000']];

let categories = [];
{ const { data } = await sb.from('categories').select('id,name,slug').order('sort_order'); categories = data || []; }

// ───────── 이미지 업로드 (큰 사진은 1600px로 줄여서) ─────────
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 900 * 1024) return file;
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return file;
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
  return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
}
async function upload(bucketFolder, file) {
  const f = await shrink(file);
  const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${bucketFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from('products').upload(path, f, { cacheControl: '31536000', upsert: false, contentType: f.type });
  if (error) throw error;
  return sb.storage.from('products').getPublicUrl(path).data.publicUrl;
}
function pickFiles(multiple = true) {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp,image/gif'; i.multiple = multiple;
    i.onchange = () => res([...i.files]); i.click();
  });
}

// ───────── 화면 ─────────
const views = {};

views.products = async () => {
  const { data } = await sb.from('products').select('id,name,price,sale_price,status,thumbnail_url,is_new,is_best,category_id,updated_at,product_variants(stock)').order('sort_order').order('created_at', { ascending: false });
  const cat = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  return `<div class="bar"><h2>상품 ${data?.length || 0}개</h2><a class="btn btn-primary" href="#product">+ 상품 등록</a></div>
  ${data?.length ? `<div style="overflow-x:auto"><table class="t"><thead><tr>
    <th scope="col" style="width:9%">사진</th><th scope="col" style="width:33%">상품명</th><th scope="col" style="width:15%">카테고리</th><th scope="col" style="width:15%">판매가</th><th scope="col" style="width:10%">재고</th><th scope="col" style="width:10%">상태</th><th scope="col" style="width:8%"><span class="sr-only">관리</span></th></tr></thead><tbody>
    ${data.map((p) => { const stock = (p.product_variants || []).reduce((n, v) => n + v.stock, 0);
      return `<tr><td>${p.thumbnail_url ? `<img src="${esc(p.thumbnail_url)}" alt="" style="width:48px;height:48px;object-fit:cover;border-radius:4px">` : '<div style="width:48px;height:48px;background:var(--soft);border-radius:4px"></div>'}</td>
      <td><a href="#product?id=${p.id}" style="color:var(--ink);font-weight:600">${esc(p.name)}</a><br><span class="help">${p.is_new ? 'NEW ' : ''}${p.is_best ? 'BEST' : ''}</span></td>
      <td>${esc(cat[p.category_id] || '-')}</td><td>${won(p.sale_price ?? p.price)}</td>
      <td style="${stock <= 3 ? 'color:var(--red);font-weight:700' : ''}">${stock}</td>
      <td><span class="pill-status ${p.status}">${P_STATUS[p.status]}</span></td>
      <td><a class="btn sm" href="#product?id=${p.id}">수정</a></td></tr>`; }).join('')}
  </tbody></table></div>` : '<div class="empty">아직 상품이 없어요. 첫 상품을 등록해 보세요!</div>'}`;
};

// 상품 편집
let draft = null;
views.product = async (params) => {
  const id = params.get('id');
  if (id) {
    const [{ data: p }, { data: vs }] = await Promise.all([
      sb.from('products').select('*').eq('id', id).maybeSingle(),
      sb.from('product_variants').select('*').eq('product_id', id).order('sort_order'),
    ]);
    if (!p) return '<div class="empty">상품을 찾을 수 없어요.</div>';
    draft = { ...p, images: [p.thumbnail_url, ...(p.image_urls || [])].filter(Boolean), variants: vs || [], removed: [] };
  } else {
    draft = { id: crypto.randomUUID(), isNew: true, name: '', category_id: categories[0]?.id, price: '', sale_price: null, status: 'draft', shipping_fee: 3000, is_new: true, is_best: false, sort_order: 0, summary: '', description: '', size_chart: [], info_notice: {}, images: [], variants: [], removed: [] };
  }
  return productForm();
};

function productForm() {
  const p = draft;
  const chart = Array.isArray(p.size_chart) ? p.size_chart : [];
  return `<div class="bar"><h2>${p.isNew ? '상품 등록' : '상품 수정'}</h2><a href="#products">← 목록</a></div>
  <form id="pform" novalidate>
  <div class="box"><h3>기본 정보</h3>
    <div class="field"><label for="f-name">상품명 *</label><input class="input" id="f-name" value="${esc(p.name)}" maxlength="80"></div>
    <div class="field"><label for="f-summary">한 줄 소개</label><input class="input" id="f-summary" value="${esc(p.summary || '')}" maxlength="120" placeholder="예: 포근한 꽈배기 짜임, 단추 없이 쏙 입히는 조끼"></div>
    <div class="grid3">
      <div class="field"><label for="f-cat">카테고리</label><select class="input" id="f-cat">${categories.map((c) => `<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="f-status">판매 상태</label><select class="input" id="f-status">${Object.entries(P_STATUS).map(([k, v]) => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label for="f-sort">진열 순서</label><input class="input" id="f-sort" type="number" value="${p.sort_order ?? 0}"><span class="help">작을수록 앞에</span></div>
    </div>
    <div class="grid3">
      <div class="field"><label for="f-price">정가 (원) *</label><input class="input" id="f-price" type="number" min="0" step="100" value="${p.price ?? ''}"></div>
      <div class="field"><label for="f-sale">판매가 (원)</label><input class="input" id="f-sale" type="number" min="0" step="100" value="${p.sale_price ?? ''}"><span class="help">비우면 할인 없음</span></div>
      <div class="field"><label for="f-ship">배송비 (원)</label><input class="input" id="f-ship" type="number" min="0" step="500" value="${p.shipping_fee ?? 3000}"></div>
    </div>
    <label class="check"><input type="checkbox" id="f-new" ${p.is_new ? 'checked' : ''}>NEW 표시</label>
    <label class="check"><input type="checkbox" id="f-best" ${p.is_best ? 'checked' : ''}>BEST 표시</label>
  </div>

  <div class="box"><h3>상품 사진</h3>
    <p class="help" style="margin:-6px 0 12px">첫 번째 사진이 대표 사진이에요. 큰 사진은 자동으로 줄여서 올라가요.</p>
    <div class="imgs" id="imgs">${p.images.map((u, i) => `<figure class="${i === 0 ? 'main' : ''}"><img src="${esc(u)}" alt="상품 사진 ${i + 1}"><figcaption>${i ? `<button type="button" data-img-main="${i}">대표로</button>` : '<button type="button" disabled>대표</button>'}<button type="button" data-img-del="${i}">삭제</button></figcaption></figure>`).join('')}</div>
    <button type="button" class="btn" id="add-img" style="margin-top:12px">사진 올리기</button>
  </div>

  <div class="box"><h3>옵션·재고</h3>
    <div class="grid2">
      <div class="field"><label for="g-colors">색상 (쉼표로 구분)</label><input class="input" id="g-colors" placeholder="예: 크림, 올리브, 차콜"></div>
      <div class="field"><label for="g-sizes">사이즈 (쉼표로 구분)</label><input class="input" id="g-sizes" placeholder="예: XS, S, M, L, XL"></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px"><label class="sr-only" for="g-stock">기본 재고</label><input class="input" id="g-stock" type="number" min="0" placeholder="기본 재고" style="width:120px"><button type="button" class="btn" id="gen-variants">조합 만들기</button><span class="help">이미 있는 조합은 건너뛰어요.</span></div>
    <div style="overflow-x:auto"><table class="t"><thead><tr><th scope="col" style="width:24%">색상</th><th scope="col" style="width:18%">사이즈</th><th scope="col" style="width:20%">추가금 (원)</th><th scope="col" style="width:16%">재고</th><th scope="col" style="width:12%">판매</th><th scope="col" style="width:10%"><span class="sr-only">삭제</span></th></tr></thead>
    <tbody id="vrows">${variantRows()}</tbody></table></div>
    <button type="button" class="btn sm" id="add-variant" style="margin-top:10px">+ 한 줄 추가</button>
  </div>

  <div class="box"><h3>사이즈표 (cm)</h3>
    <div style="overflow-x:auto"><table class="t"><thead><tr><th scope="col" style="width:16%">사이즈</th><th scope="col" style="width:19%">목둘레</th><th scope="col" style="width:19%">가슴둘레</th><th scope="col" style="width:19%">등길이</th><th scope="col" style="width:19%">권장 체중</th><th scope="col" style="width:8%"><span class="sr-only">삭제</span></th></tr></thead>
    <tbody id="crows">${chart.map((r, i) => chartRow(r, i)).join('')}</tbody></table></div>
    <div style="display:flex;gap:8px;margin-top:10px"><button type="button" class="btn sm" id="add-chart">+ 한 줄 추가</button><button type="button" class="btn sm" id="chart-from-variants">옵션 사이즈로 채우기</button></div>
  </div>

  <div class="box"><h3>상품정보제공고시 (의류)</h3>
    <div class="grid2">${NOTICE.map(([k, label, ph]) => `<div class="field"><label for="n-${k}">${label}</label><input class="input" id="n-${k}" value="${esc(p.info_notice?.[k] || '')}" placeholder="${esc(ph)}"></div>`).join('')}</div>
  </div>

  <div class="box"><h3>상세페이지</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <button type="button" class="btn sm" id="tpl">기본 템플릿 넣기</button>
      <button type="button" class="btn sm" id="desc-img">사진 넣기</button>
      <button type="button" class="btn sm" id="desc-preview">미리보기 새로고침</button>
    </div>
    <div class="grid2" style="gap:14px">
      <div class="field"><label for="f-desc">내용 (HTML)</label><textarea class="input" id="f-desc" style="min-height:420px;font-family:ui-monospace,monospace;font-size:13px">${esc(p.description || '')}</textarea></div>
      <div><p style="font-size:14px;font-weight:600;color:var(--ink);margin:0 0 6px">미리보기</p><div class="preview desc" id="preview">${p.description || '<p class="help">내용을 넣으면 여기에 보여요.</p>'}</div></div>
    </div>
  </div>

  <div class="sticky-save">
    ${p.isNew ? '' : '<button type="button" class="btn" id="del-product" style="margin-right:auto;color:var(--red)">상품 삭제</button>'}
    ${p.isNew ? '' : `<a class="btn" href="product.html?id=${p.id}" target="_blank" rel="noopener">쇼핑몰에서 보기</a>`}
    <button type="submit" class="btn btn-primary">저장</button>
  </div>
  </form>`;
}
function variantRows() {
  return draft.variants.map((v, i) => `<tr data-vi="${i}">
    <td><label class="sr-only" for="v-color-${i}">색상</label><input class="input" id="v-color-${i}" data-v="color" value="${esc(v.color || '')}"></td>
    <td><label class="sr-only" for="v-size-${i}">사이즈</label><input class="input" id="v-size-${i}" data-v="size" value="${esc(v.size || '')}"></td>
    <td><label class="sr-only" for="v-extra-${i}">추가금</label><input class="input" id="v-extra-${i}" data-v="extra_price" type="number" step="100" value="${v.extra_price || 0}"></td>
    <td><label class="sr-only" for="v-stock-${i}">재고</label><input class="input" id="v-stock-${i}" data-v="stock" type="number" min="0" value="${v.stock ?? 0}"></td>
    <td><label class="check" style="margin:0"><input type="checkbox" data-v="is_active" ${v.is_active !== false ? 'checked' : ''}><span class="sr-only">판매</span></label></td>
    <td><button type="button" class="btn sm" data-vdel="${i}" aria-label="옵션 삭제">✕</button></td></tr>`).join('') || '<tr><td colspan="6" class="help">옵션이 없어요. 위에서 색상·사이즈를 넣고 "조합 만들기"를 눌러 주세요.</td></tr>';
}
function chartRow(r = {}, i) {
  return `<tr data-ci="${i}">${['size', 'neck', 'chest', 'back', 'weight'].map((k) => `<td><label class="sr-only" for="c-${k}-${i}">${k}</label><input class="input" id="c-${k}-${i}" data-c="${k}" value="${esc(r[k] || '')}"></td>`).join('')}<td><button type="button" class="btn sm" data-cdel aria-label="줄 삭제">✕</button></td></tr>`;
}
function syncDraft() {
  if (!draft || !$('pform')) return;
  document.querySelectorAll('#vrows tr[data-vi]').forEach((tr) => {
    const v = draft.variants[+tr.dataset.vi];
    tr.querySelectorAll('[data-v]').forEach((el) => {
      const k = el.dataset.v;
      v[k] = el.type === 'checkbox' ? el.checked : (k === 'stock' || k === 'extra_price') ? Math.round(Number(el.value) || 0) : el.value.trim();
    });
  });
}
function readChart() {
  return [...document.querySelectorAll('#crows tr')].map((tr) => Object.fromEntries([...tr.querySelectorAll('[data-c]')].map((el) => [el.dataset.c, el.value.trim()]))).filter((r) => r.size);
}
function redrawImages() {
  const keep = window.scrollY; const html = productForm();
  const fragment = document.createElement('div'); fragment.innerHTML = html;
  $('imgs').replaceWith(fragment.querySelector('#imgs')); window.scrollTo(0, keep);
}

const TEMPLATE = `<h3>이런 점이 좋아요</h3>
<ul>
  <li>[포인트 1: 예) 부드러운 니트 소재로 털 날림이 적어요]</li>
  <li>[포인트 2: 예) 앞발만 넣으면 쏙, 입히기 쉬워요]</li>
  <li>[포인트 3: 예) 배 쪽이 짧아 배변에 방해되지 않아요]</li>
</ul>
<!-- 사진 넣기 버튼으로 착용 사진을 여기에 넣으세요 -->
<h3>소재와 두께</h3>
<p>[소재 설명: 예) 면 80%, 폴리 20% · 두께 보통 · 신축성 좋음]</p>
<h3>사이즈 팁</h3>
<p>가슴둘레를 기준으로 골라 주세요. [모델 정보: 예) 말티즈 3.2kg, 가슴둘레 38cm, S 착용]</p>
<h3>세탁 방법</h3>
<p>[예) 찬물 손세탁 후 그늘에서 뉘어 말려 주세요. 건조기는 사용하지 마세요.]</p>`;

views.orders = async (params) => {
  const status = params.get('status') || 'all';
  let q = sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(100);
  q = status === 'all' ? q.neq('status', 'pending') : q.eq('status', status);
  const { data } = await q;
  const filters = [['all', '전체'], ['paid', '결제 완료'], ['preparing', '배송 준비중'], ['shipped', '배송중'], ['delivered', '배송 완료'], ['cancel_requested', '취소 요청'], ['return_requested', '반품 요청'], ['cancelled', '취소']];
  return `<div class="bar"><h2>주문</h2></div>
  <div class="pills" style="margin-bottom:14px">${filters.map(([k, v]) => `<a class="pill" href="#orders?status=${k}" aria-pressed="${k === status}" style="display:inline-flex;align-items:center">${v}</a>`).join('')}</div>
  ${data?.length ? data.map((o) => `<details class="box" style="margin-bottom:10px">
    <summary style="cursor:pointer;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;list-style:none">
      <span class="pill-status ${o.status}">${O_STATUS[o.status]}</span>
      <strong style="color:var(--ink)">${esc(o.order_no)}</strong>
      <span class="help">${date(o.created_at)} · ${esc(o.orderer_name)}${o.user_id ? '' : ' (비회원)'}</span>
      <strong style="margin-left:auto;color:var(--ink)">${won(o.total_amount)}</strong>
    </summary>
    <div style="margin-top:14px;border-top:1px solid var(--line-soft);padding-top:14px">
      ${o.order_items.map((i) => `<p style="margin:0 0 4px;font-size:14px">${esc(i.product_name)} <span class="help">${esc(i.option_text || '')} · ${i.quantity}개 · ${won(i.line_total)}</span></p>`).join('')}
      <div class="grid2" style="margin-top:12px;font-size:14px;line-height:1.7">
        <p style="margin:0"><strong>주문자</strong> ${esc(o.orderer_name)} · ${esc(o.orderer_phone)}${o.orderer_email ? ` · ${esc(o.orderer_email)}` : ''}<br>
        <strong>받는 분</strong> ${esc(o.receiver_name)} · ${esc(o.receiver_phone)}<br>(${esc(o.zipcode)}) ${esc(o.address1)} ${esc(o.address2 || '')}<br>${o.delivery_memo ? `<strong>메모</strong> ${esc(o.delivery_memo)}` : ''}</p>
        <p style="margin:0">상품 ${won(o.subtotal)} · 배송비 ${won(o.shipping_fee)}<br>할인 -${won(o.discount_amount)} · 적립금 -${won(o.points_used)}<br><strong>결제 ${won(o.total_amount)}</strong> ${esc(o.payment_method || '')}${o.paid_at ? ` · ${date(o.paid_at)}` : ''}</p>
      </div>
      <form data-order="${o.id}" class="grid3" style="margin-top:12px;align-items:end" novalidate>
        <div class="field"><label for="os-${o.id}">상태</label><select class="input" id="os-${o.id}" name="status">${Object.entries(O_STATUS).filter(([k]) => k !== 'pending').map(([k, v]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label for="oc-${o.id}">택배사</label><input class="input" id="oc-${o.id}" name="courier" value="${esc(o.courier || '')}" placeholder="예: CJ대한통운"></div>
        <div class="field"><label for="ot-${o.id}">송장번호</label><input class="input" id="ot-${o.id}" name="tracking_no" value="${esc(o.tracking_no || '')}"></div>
        <div class="field" style="grid-column:1/-1"><label for="om-${o.id}">관리자 메모</label><input class="input" id="om-${o.id}" name="admin_memo" value="${esc(o.admin_memo || '')}"></div>
        <div><button class="btn btn-primary" type="submit">저장</button></div>
      </form>
      <p class="help" style="margin:10px 0 0">결제 취소·환불은 결제 연동 후 이 화면에서 처리할 수 있게 추가돼요.</p>
    </div></details>`).join('') : '<div class="empty">해당하는 주문이 없어요.</div>'}`;
};

views.reviews = async () => {
  const { data } = await sb.from('reviews').select('id,rating,content,image_urls,pet_info,is_hidden,created_at,products(name,id)').order('created_at', { ascending: false }).limit(100);
  return `<div class="bar"><h2>리뷰</h2></div>
  ${data?.length ? data.map((r) => `<div class="box" style="margin-bottom:10px;${r.is_hidden ? 'opacity:.6' : ''}">
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span><strong style="color:var(--ink)">${'★'.repeat(r.rating)}</strong> <a href="product.html?id=${r.products?.id}" target="_blank" rel="noopener">${esc(r.products?.name || '')}</a> <span class="help">${date(r.created_at)}${r.pet_info ? ` · ${esc(r.pet_info)}` : ''}</span></span>
    <button type="button" class="btn sm" data-review="${r.id}" data-hidden="${r.is_hidden}">${r.is_hidden ? '다시 보이기' : '숨기기'}</button></div>
    <p style="margin:8px 0 0;white-space:pre-line;font-size:14px">${esc(r.content)}</p>
    ${r.image_urls?.length ? `<div style="display:flex;gap:6px;margin-top:8px">${r.image_urls.map((u) => `<img src="${esc(u)}" alt="리뷰 사진" style="width:72px;height:72px;object-fit:cover;border-radius:4px">`).join('')}</div>` : ''}
  </div>`).join('') : '<div class="empty">아직 리뷰가 없어요.</div>'}`;
};

views.coupons = async () => {
  const { data } = await sb.from('coupons').select('*, user_coupons(count)').order('created_at', { ascending: false });
  return `<div class="bar"><h2>쿠폰</h2></div>
  ${data?.length ? `<div style="overflow-x:auto;margin-bottom:16px"><table class="t"><thead><tr><th scope="col" style="width:28%">쿠폰</th><th scope="col" style="width:16%">할인</th><th scope="col" style="width:20%">조건</th><th scope="col" style="width:14%">발급 수</th><th scope="col" style="width:22%"><span class="sr-only">관리</span></th></tr></thead><tbody>
    ${data.map((c) => `<tr><td><strong style="color:var(--ink)">${esc(c.name)}</strong><br><span class="help">${c.code ? `코드 ${esc(c.code)}` : ''}${c.auto_issue_on_signup ? ' 가입 시 자동 발급' : ''}${c.ends_at ? ` · ~${new Date(c.ends_at).toLocaleDateString('ko-KR')}` : ''}</span></td>
      <td>${c.discount_type === 'percent' ? `${c.discount_value}%` : won(c.discount_value)}${c.max_discount_amount ? `<br><span class="help">최대 ${won(c.max_discount_amount)}</span>` : ''}</td>
      <td>${c.min_order_amount ? `${won(c.min_order_amount)} 이상` : '없음'}</td>
      <td>${c.user_coupons?.[0]?.count ?? 0}${c.total_limit ? ` / ${c.total_limit}` : ''}</td>
      <td style="white-space:nowrap"><button type="button" class="btn sm" data-coupon-toggle="${c.id}" data-active="${c.is_active}">${c.is_active ? '사용 중지' : '다시 사용'}</button> <button type="button" class="btn sm" data-coupon-del="${c.id}">삭제</button></td></tr>`).join('')}
  </tbody></table></div>` : ''}
  <form class="box" id="cform" novalidate><h3>새 쿠폰</h3>
    <div class="grid2">
      <div class="field"><label for="c-name">쿠폰 이름 *</label><input class="input" id="c-name" placeholder="예: 신규가입 3,000원 쿠폰"></div>
      <div class="field"><label for="c-code">쿠폰 코드</label><input class="input" id="c-code" placeholder="입력하면 코드로 등록, 비우면 발급형"></div>
    </div>
    <div class="grid3">
      <div class="field"><label for="c-type">할인 방식</label><select class="input" id="c-type"><option value="amount">금액 (원)</option><option value="percent">비율 (%)</option></select></div>
      <div class="field"><label for="c-value">할인 값 *</label><input class="input" id="c-value" type="number" min="1"></div>
      <div class="field"><label for="c-max">최대 할인 (원)</label><input class="input" id="c-max" type="number" min="0" placeholder="비율 할인일 때"></div>
      <div class="field"><label for="c-min">최소 주문 금액 (원)</label><input class="input" id="c-min" type="number" min="0" value="0"></div>
      <div class="field"><label for="c-start">시작</label><input class="input" id="c-start" type="datetime-local"></div>
      <div class="field"><label for="c-end">종료</label><input class="input" id="c-end" type="datetime-local"></div>
    </div>
    <div class="field" style="max-width:240px"><label for="c-limit">총 발급 한도</label><input class="input" id="c-limit" type="number" min="1" placeholder="비우면 제한 없음"></div>
    <label class="check"><input type="checkbox" id="c-auto">회원가입하면 자동으로 주기</label>
    <div style="margin-top:14px"><button class="btn btn-primary" type="submit">쿠폰 만들기</button></div>
  </form>`;
};

views.banners = async () => {
  const { data } = await sb.from('banners').select('*').order('sort_order');
  return `<div class="bar"><h2>메인 배너</h2></div>
  <p class="help" style="margin:-8px 0 14px">메인 화면 강아지 그림 아래에 기획전·이벤트 배너로 보여요.</p>
  ${(data || []).map((b) => `<div class="box" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:10px;${b.is_active ? '' : 'opacity:.6'}">
    <img src="${esc(b.image_url)}" alt="" style="width:160px;height:90px;object-fit:cover;border-radius:6px">
    <div style="flex:1;min-width:180px"><strong style="color:var(--ink)">${esc(b.title || '(제목 없음)')}</strong><br><span class="help">${esc(b.subtitle || '')}${b.link_url ? ` · ${esc(b.link_url)}` : ''}<br>순서 ${b.sort_order}${b.ends_at ? ` · ~${date(b.ends_at)}` : ''}</span></div>
    <button type="button" class="btn sm" data-banner-toggle="${b.id}" data-active="${b.is_active}">${b.is_active ? '숨기기' : '보이기'}</button>
    <button type="button" class="btn sm" data-banner-del="${b.id}">삭제</button></div>`).join('')}
  <form class="box" id="bform" novalidate><h3>새 배너</h3>
    <div class="grid2">
      <div class="field"><label for="b-title">제목</label><input class="input" id="b-title" placeholder="예: 겨울 패딩 기획전"></div>
      <div class="field"><label for="b-sub">설명</label><input class="input" id="b-sub" placeholder="예: 최대 30% 할인"></div>
      <div class="field"><label for="b-link">누르면 갈 곳</label><input class="input" id="b-link" placeholder="예: products.html?c=outer"></div>
      <div class="field"><label for="b-sort">순서</label><input class="input" id="b-sort" type="number" value="0"></div>
      <div class="field"><label for="b-start">시작</label><input class="input" id="b-start" type="datetime-local"></div>
      <div class="field"><label for="b-end">종료</label><input class="input" id="b-end" type="datetime-local"></div>
    </div>
    <div class="field"><span style="font-size:14px;font-weight:600;color:var(--ink)">배너 사진 * <span class="help" style="font-weight:400">(가로형, 예: 1200×675)</span></span>
      <div style="display:flex;gap:10px;align-items:center"><button type="button" class="btn" id="b-pick">사진 고르기</button><img id="b-img" alt="" hidden style="width:160px;height:90px;object-fit:cover;border-radius:6px"></div></div>
    <button class="btn btn-primary" type="submit">배너 추가</button>
  </form>`;
};

views.settings = async () => {
  const { data: s } = await sb.from('shop_settings').select('*').eq('id', 1).maybeSingle();
  const f = (k, label, ph = '', type = 'text', help = '') => `<div class="field"><label for="s-${k}">${label}</label><input class="input" id="s-${k}" type="${type}" value="${esc(s?.[k] ?? '')}" placeholder="${esc(ph)}">${help ? `<span class="help">${help}</span>` : ''}</div>`;
  return `<div class="bar"><h2>쇼핑몰 설정</h2></div>
  <form id="sform" novalidate>
  <div class="box"><h3>사업자 정보 <span class="help" style="font-weight:400">(사이트 하단·약관에 자동 표시)</span></h3>
    <div class="grid2">${f('company_name', '상호')}${f('ceo_name', '대표자')}${f('business_no', '사업자등록번호', '000-00-00000')}${f('mail_order_no', '통신판매업 신고번호', '제0000-지역-0000호')}</div>
    ${f('address', '사업장 주소')}
    <div class="grid2">${f('privacy_officer', '개인정보보호책임자')}${f('effective_date', '약관 시행일', '예: 2027년 1월 1일')}</div>
  </div>
  <div class="box"><h3>고객센터</h3>
    <div class="grid3">${f('cs_phone', '전화번호')}${f('cs_email', '이메일', '', 'email')}${f('cs_hours', '운영 시간', '예: 평일 10:00~17:00 (점심 12~13시)')}</div>
  </div>
  <div class="box"><h3>배송·교환</h3>
    <div class="grid3">${f('free_shipping_threshold', '무료배송 기준 (원)', '', 'number', '이 금액 이상이면 배송비 무료')}${f('extra_shipping_fee_jeju', '제주·도서산간 추가 (원)', '', 'number')}${f('courier', '택배사', '예: CJ대한통운')}</div>
    <div class="grid2">${f('return_fee', '반품 배송비 (편도, 원)', '', 'number')}${f('ship_days', '출고 안내', '예: 결제 후 1~3영업일 출고')}</div>
    ${f('return_address', '교환·반품 주소')}
  </div>
  <div class="box"><h3>적립금</h3>
    <div class="grid3">${f('point_rate', '구매 적립률 (%)', '', 'number')}${f('review_point_text', '글 리뷰 적립 (원)', '', 'number')}${f('review_point_photo', '포토 리뷰 적립 (원)', '', 'number')}</div>
  </div>
  <div class="sticky-save"><button class="btn btn-primary" type="submit">저장</button></div>
  </form>`;
};

// ───────── 라우팅 ─────────
async function route() {
  const [key, query] = (location.hash.slice(1) || 'products').split('?');
  const name = views[key] ? key : 'products';
  const navKey = name === 'product' ? 'products' : name;
  document.querySelectorAll('#adm-nav a').forEach((a) => { if (a.getAttribute('href') === `#${navKey}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  body.innerHTML = '<p class="help">불러오는 중…</p>';
  try { body.innerHTML = await views[name](new URLSearchParams(query || '')); }
  catch (e) { console.error(e); body.innerHTML = '<div class="empty">불러오지 못했어요. 새로고침해 주세요.</div>'; }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

// ───────── 클릭 ─────────
let bannerUrl = null;
body.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  try {
    // 상품 사진
    if (b.id === 'add-img') {
      const files = await pickFiles(); if (!files.length) return;
      b.disabled = true; b.textContent = '올리는 중…';
      for (const f of files) draft.images.push(await upload(`items/${draft.id}`, f));
      syncDraft(); redrawImages(); b.disabled = false; b.textContent = '사진 올리기';
    }
    if (b.dataset.imgMain) { const i = +b.dataset.imgMain; const [u] = draft.images.splice(i, 1); draft.images.unshift(u); redrawImages(); }
    if (b.dataset.imgDel) { draft.images.splice(+b.dataset.imgDel, 1); redrawImages(); }
    // 옵션
    if (b.id === 'gen-variants') {
      syncDraft();
      const split = (s) => s.split(/[,，]/).map((x) => x.trim()).filter(Boolean);
      const colors = split(val('g-colors')); const sizes = split(val('g-sizes'));
      const stock = num('g-stock', 0);
      const combos = (colors.length ? colors : [null]).flatMap((c) => (sizes.length ? sizes : [null]).map((z) => [c, z]));
      let added = 0;
      combos.forEach(([c, z], i) => {
        if (draft.variants.some((v) => (v.color || null) === c && (v.size || null) === z)) return;
        draft.variants.push({ color: c, size: z, extra_price: 0, stock, is_active: true, sort_order: draft.variants.length + i }); added++;
      });
      $('vrows').innerHTML = variantRows(); toast(`옵션 ${added}개를 만들었어요`);
    }
    if (b.id === 'add-variant') { syncDraft(); draft.variants.push({ color: '', size: '', extra_price: 0, stock: 0, is_active: true }); $('vrows').innerHTML = variantRows(); }
    if (b.dataset.vdel) { syncDraft(); const [v] = draft.variants.splice(+b.dataset.vdel, 1); if (v.id) draft.removed.push(v.id); $('vrows').innerHTML = variantRows(); }
    // 사이즈표
    if (b.id === 'add-chart') $('crows').insertAdjacentHTML('beforeend', chartRow({}, Date.now()));
    if (b.dataset.cdel !== undefined) b.closest('tr').remove();
    if (b.id === 'chart-from-variants') {
      syncDraft(); const have = new Set(readChart().map((r) => r.size));
      [...new Set(draft.variants.map((v) => v.size).filter(Boolean))].forEach((z, i) => { if (!have.has(z)) $('crows').insertAdjacentHTML('beforeend', chartRow({ size: z }, Date.now() + i)); });
    }
    // 상세페이지
    if (b.id === 'tpl') { const t = $('f-desc'); t.value = t.value ? `${t.value}\n${TEMPLATE}` : TEMPLATE; $('preview').innerHTML = t.value; }
    if (b.id === 'desc-img') {
      const files = await pickFiles(); if (!files.length) return;
      b.disabled = true; const t = $('f-desc'); const pos = t.selectionStart ?? t.value.length; let html = '';
      for (const f of files) html += `\n<img src="${await upload(`items/${draft.id}/detail`, f)}" alt="${esc(val('f-name'))} 상세 사진">\n`;
      t.value = t.value.slice(0, pos) + html + t.value.slice(pos); $('preview').innerHTML = t.value; b.disabled = false;
    }
    if (b.id === 'desc-preview') $('preview').innerHTML = $('f-desc').value;
    if (b.id === 'del-product') {
      if (!confirm(`"${draft.name}" 상품을 삭제할까요?\n주문 내역에는 상품명이 그대로 남아요. 되돌릴 수 없어요.`)) return;
      const { error } = await sb.from('products').delete().eq('id', draft.id);
      if (error) throw error; toast('상품을 삭제했어요'); location.hash = 'products';
    }
    // 리뷰
    if (b.dataset.review) {
      const { error } = await sb.from('reviews').update({ is_hidden: b.dataset.hidden !== 'true' }).eq('id', b.dataset.review);
      if (error) throw error; route();
    }
    // 쿠폰
    if (b.dataset.couponToggle) { await sb.from('coupons').update({ is_active: b.dataset.active !== 'true' }).eq('id', b.dataset.couponToggle); route(); }
    if (b.dataset.couponDel) {
      if (!confirm('이 쿠폰을 삭제할까요? 이미 받은 회원의 쿠폰함에서도 사라져요.')) return;
      const { error } = await sb.from('coupons').delete().eq('id', b.dataset.couponDel); if (error) throw error; route();
    }
    // 배너
    if (b.id === 'b-pick') {
      const [f] = await pickFiles(false); if (!f) return;
      b.disabled = true; bannerUrl = await upload('banners', f); b.disabled = false;
      const img = $('b-img'); img.src = bannerUrl; img.hidden = false;
    }
    if (b.dataset.bannerToggle) { await sb.from('banners').update({ is_active: b.dataset.active !== 'true' }).eq('id', b.dataset.bannerToggle); route(); }
    if (b.dataset.bannerDel) { if (!confirm('이 배너를 삭제할까요?')) return; await sb.from('banners').delete().eq('id', b.dataset.bannerDel); route(); }
  } catch (err) {
    console.error(err); toast('처리하지 못했어요. 다시 시도해 주세요.');
    b.disabled = false;
  }
});

// ───────── 저장 ─────────
body.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    if (e.target.id === 'pform') await saveProduct();
    if (e.target.dataset.order) {
      const fd = new FormData(e.target); const patch = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v).trim() || null]));
      const now = new Date().toISOString();
      if (patch.status === 'shipped') patch.shipped_at = now;
      if (patch.status === 'delivered') patch.delivered_at = now;
      if (patch.status === 'cancelled') patch.cancelled_at = now;
      const { error } = await sb.from('orders').update(patch).eq('id', e.target.dataset.order);
      if (error) throw error; toast('주문을 저장했어요');
    }
    if (e.target.id === 'cform') {
      if (!val('c-name') || !num('c-value')) { toast('쿠폰 이름과 할인 값을 넣어 주세요'); return; }
      if (val('c-type') === 'percent' && num('c-value') > 100) { toast('비율 할인은 100% 이하로 넣어 주세요'); return; }
      const { error } = await sb.from('coupons').insert({
        name: val('c-name'), code: val('c-code') || null, discount_type: val('c-type'), discount_value: num('c-value'),
        max_discount_amount: num('c-max'), min_order_amount: num('c-min', 0), starts_at: fromLocalInput(val('c-start')), ends_at: fromLocalInput(val('c-end')),
        total_limit: num('c-limit'), auto_issue_on_signup: $('c-auto').checked,
      });
      if (error) { toast(error.code === '23505' ? '이미 있는 쿠폰 코드예요' : '저장하지 못했어요'); return; }
      toast('쿠폰을 만들었어요'); route();
    }
    if (e.target.id === 'bform') {
      if (!bannerUrl) { toast('배너 사진을 골라 주세요'); return; }
      const { error } = await sb.from('banners').insert({ title: val('b-title') || null, subtitle: val('b-sub') || null, link_url: val('b-link') || null, sort_order: Number(val('b-sort')) || 0, image_url: bannerUrl, starts_at: fromLocalInput(val('b-start')), ends_at: fromLocalInput(val('b-end')) });
      if (error) throw error; bannerUrl = null; toast('배너를 추가했어요'); route();
    }
    if (e.target.id === 'sform') {
      const keys = ['company_name', 'ceo_name', 'business_no', 'mail_order_no', 'address', 'privacy_officer', 'effective_date', 'cs_phone', 'cs_email', 'cs_hours', 'courier', 'ship_days', 'return_address'];
      const nums = ['free_shipping_threshold', 'extra_shipping_fee_jeju', 'return_fee', 'review_point_text', 'review_point_photo'];
      const patch = Object.fromEntries(keys.map((k) => [k, val(`s-${k}`) || null]));
      nums.forEach((k) => { patch[k] = num(`s-${k}`, k.startsWith('review') || k === 'free_shipping_threshold' || k === 'extra_shipping_fee_jeju' ? 0 : null); });
      patch.point_rate = Math.min(Math.max(Number(val('s-point_rate')) || 0, 0), 99);
      patch.updated_at = new Date().toISOString();
      const { error } = await sb.from('shop_settings').update(patch).eq('id', 1);
      if (error) throw error; toast('설정을 저장했어요');
    }
  } catch (err) { console.error(err); toast('저장하지 못했어요. 입력값을 확인해 주세요.'); }
  finally { if (btn) btn.disabled = false; }
});

async function saveProduct() {
  syncDraft();
  const name = val('f-name'); const price = num('f-price'); const sale = num('f-sale');
  if (!name) { toast('상품명을 넣어 주세요'); $('f-name').focus(); return; }
  if (price === null) { toast('정가를 넣어 주세요'); $('f-price').focus(); return; }
  if (sale !== null && sale > price) { toast('판매가는 정가보다 클 수 없어요'); $('f-sale').focus(); return; }
  const status = val('f-status');
  if (status === 'active' && !draft.variants.some((v) => v.is_active !== false)) { toast('판매하려면 옵션을 하나 이상 만들어 주세요'); return; }
  const seen = new Set();
  for (const v of draft.variants) { const k = `${v.color || ''}|${v.size || ''}`; if (seen.has(k)) { toast(`같은 옵션이 두 번 있어요: ${v.color || ''} ${v.size || ''}`); return; } seen.add(k); }

  const row = {
    id: draft.id, name, summary: val('f-summary') || null, category_id: Number(val('f-cat')) || null, status,
    price, sale_price: sale, shipping_fee: num('f-ship', 0), sort_order: Number(val('f-sort')) || 0,
    is_new: $('f-new').checked, is_best: $('f-best').checked,
    thumbnail_url: draft.images[0] || null, image_urls: draft.images.slice(1),
    size_chart: readChart(), description: $('f-desc').value.trim() || null,
    info_notice: Object.fromEntries(NOTICE.map(([k]) => [k, val(`n-${k}`)]).filter(([, v]) => v)),
  };
  const { error } = await sb.from('products').upsert(row);
  if (error) throw error;

  if (draft.removed.length) { const { error: de } = await sb.from('product_variants').delete().in('id', draft.removed); if (de) throw de; draft.removed = []; }
  const vrows = draft.variants.map((v, i) => ({
    ...(v.id ? { id: v.id } : {}), product_id: draft.id, color: v.color || null, size: v.size || null,
    extra_price: v.extra_price || 0, stock: Math.max(0, v.stock || 0), is_active: v.is_active !== false, sort_order: i,
  }));
  const existing = vrows.filter((v) => v.id); const fresh = vrows.filter((v) => !v.id);
  if (existing.length) { const { error: ue } = await sb.from('product_variants').upsert(existing); if (ue) throw ue; }
  if (fresh.length) { const { error: ie } = await sb.from('product_variants').insert(fresh); if (ie) throw ie; }
  toast('상품을 저장했어요');
  location.hash = `product?id=${draft.id}`;
  if (!draft.isNew) route();
}

route();
