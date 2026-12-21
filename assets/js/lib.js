// 루시 공통 스크립트: Supabase 연결, 장바구니, 머리글/바닥글, 상품 카드
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// 공개용 키(publishable)만 넣는다. 결제 비밀키 같은 건 절대 여기에 넣지 않는다.
export const SUPABASE_URL = 'https://bqopapluogsilignvsth.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_0R_TnI8j1hIJZGmhUhAPpg_18JD37Fk';
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

export const CATEGORIES = [
  ['outer', '아우터·패딩'], ['knit', '니트·가디건'], ['tops', '티셔츠·맨투맨'],
  ['dress', '원피스'], ['allinone', '올인원·잠옷'], ['raincoat', '레인코트'], ['acc', '액세서리'],
];

export const won = (n) => `${Number(n || 0).toLocaleString('ko-KR')}원`;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const qs = (k) => new URLSearchParams(location.search).get(k);
export const $ = (sel, el = document) => el.querySelector(sel);

export function salePrice(p) { return p.sale_price ?? p.price; }
export function discountRate(p) {
  return p.sale_price != null && p.sale_price < p.price ? Math.round((1 - p.sale_price / p.price) * 100) : 0;
}

export function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

// ───────── 장바구니 (비회원도 쓰도록 브라우저에 저장) ─────────
const CART_KEY = 'lucy_cart_v1';
export const cart = {
  read() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } },
  write(items) { try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch {} updateCartCount(); },
  add(variantId, qty) {
    const items = cart.read();
    const found = items.find((i) => i.variantId === variantId);
    if (found) found.qty = Math.min(found.qty + qty, 99); else items.push({ variantId, qty });
    cart.write(items);
  },
  setQty(variantId, qty) { cart.write(cart.read().map((i) => (i.variantId === variantId ? { ...i, qty } : i))); },
  remove(variantId) { cart.write(cart.read().filter((i) => i.variantId !== variantId)); },
  clear() { cart.write([]); },
  count() { return cart.read().reduce((n, i) => n + i.qty, 0); },
};
function updateCartCount() { document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = cart.count(); }); }

// ───────── 아이콘 / 로고 ─────────
export const icons = {
  heart: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#23251d" stroke-width="2" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  bag: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#23251d" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1.5 12h-11z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6c6e63" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
  info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2c84e0" stroke-width="2" style="flex:none;margin-top:2px" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
};
const LOGO = '<svg width="36" height="36" viewBox="0 0 48 48" aria-hidden="true"><g stroke="#23251d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14 c-7 2 -9 13 -7 21 c1 4 6 4 7 0 c2 -4 2 -10 3 -16" fill="#c98f5a"/><path d="M36 14 c7 2 9 13 7 21 c-1 4 -6 4 -7 0 c-2 -4 -2 -10 -3 -16" fill="#c98f5a"/><path d="M24 7 c-12 0 -19 8 -19 18 c0 11 8 17 19 17 c11 0 19 -6 19 -17 c0 -10 -7 -18 -19 -18z" fill="#f6e6cc"/><ellipse cx="24" cy="35" rx="10" ry="6.5" fill="#fffaf0" stroke="none"/><ellipse cx="17" cy="24" rx="2.6" ry="3.1" fill="#23251d" stroke="none"/><ellipse cx="31" cy="24" rx="2.6" ry="3.1" fill="#23251d" stroke="none"/><circle cx="18" cy="22.8" r="1" fill="#fff" stroke="none"/><circle cx="32" cy="22.8" r="1" fill="#fff" stroke="none"/><path d="M21 30 c0 -2 6 -2 6 0 c0 2 -2 3 -3 3 c-1 0 -3 -1 -3 -3z" fill="#23251d" stroke-width="1.2"/><path d="M24 33 v1.5 c-1 2 -3.5 2 -4.5 0.5 M24 34.5 c1 2 3.5 2 4.5 0.5" fill="none" stroke-width="1.6"/></g></svg>';

// ───────── 머리글 / 바닥글 ─────────
let settingsCache;
export async function getSettings() {
  if (!settingsCache) {
    const { data } = await sb.from('shop_settings').select('*').eq('id', 1).maybeSingle();
    settingsCache = data || {};
  }
  return settingsCache;
}

export async function renderChrome({ active } = {}) {
  const s = await getSettings();
  const { data: { session } } = await sb.auth.getSession();
  const free = s.free_shipping_threshold ? `${won(s.free_shipping_threshold)} 이상 무료배송` : '';
  const nav = [['best', 'BEST', 'strong'], ['new', 'NEW', 'strong'], ...CATEGORIES.map(([k, v]) => [k, v, ''])]
    .map(([k, v, cls]) => `<a href="products.html?c=${k}" class="${cls}" ${active === k ? 'aria-current="page"' : ''}>${v}</a>`).join('');

  const header = document.getElementById('site-header');
  if (header) {
    header.innerHTML = `
      <div role="note" style="background:#23251d;color:#fff;text-align:center;font-size:14px;font-weight:600;padding:9px 16px">오픈 준비 중이에요. 아직 주문할 수 없고, 보이는 상품은 샘플이에요.</div>
      ${free ? `<div class="topbar"><span>${free}</span><span>포토 리뷰 작성 시 적립금 지급</span></div>` : ''}
      <header class="site-header"><div class="wrap">
        <a class="logo" href="index.html" aria-label="루시 홈">${LOGO}<b>LUCY</b><span>루시</span></a>
        <nav class="gnb" aria-label="카테고리">${nav}</nav>
        <div class="header-tools">
          <form class="search" action="products.html" role="search">
            <label class="sr-only" for="q">상품 검색</label>${icons.search}
            <input id="q" name="q" type="search" placeholder="니트, 패딩…" value="${esc(qs('q') || '')}">
          </form>
          ${session ? '<a class="tool-link" href="mypage.html">마이페이지</a>' : '<a class="tool-link" href="login.html">로그인</a>'}
          <a class="cart-link" href="cart.html">${icons.bag}<span class="cart-text">장바구니</span> <span data-cart-count>${cart.count()}</span></a>
        </div>
      </div></header>`;
  }

  const footer = document.getElementById('site-footer');
  if (footer) {
    const v = (x, ph) => esc(x || ph);
    footer.innerHTML = `
      <footer class="site-footer"><div class="wrap">
        <div class="footer-grid">
          <div><h2>고객센터</h2><p style="margin:0;font-size:20px;font-weight:700;color:var(--ink)">${v(s.cs_phone, '[전화번호]')}</p>
            <p style="margin:4px 0 0">${v(s.cs_hours, '[운영 시간]')}<br>${v(s.cs_email, '[이메일]')}</p></div>
          <div><h2>쇼핑 안내</h2><a href="mypage.html">주문·배송 조회</a><a href="order-lookup.html">비회원 주문 조회</a><a href="policy.html#refund">교환·반품 안내</a><a href="size-guide.html">사이즈 가이드</a></div>
          <div><h2>정책</h2><a href="policy.html#terms">이용약관</a><a href="policy.html#privacy" style="color:var(--ink);font-weight:700">개인정보처리방침</a></div>
          <div class="footer-biz"><h2>사업자 정보</h2>
            상호 ${v(s.company_name, '[상호]')} · 대표 ${v(s.ceo_name, '[대표자]')}<br>
            사업자등록번호 ${v(s.business_no, '[000-00-00000]')}<br>
            통신판매업 신고 ${v(s.mail_order_no, '[신고번호]')}<br>
            주소 ${v(s.address, '[사업장 주소]')}<br>
            개인정보보호책임자 ${v(s.privacy_officer, '[이름]')}</div>
        </div>
        <p class="copyright">© LUCY. All rights reserved.</p>
      </div></footer>`;
  }
}

// ───────── 상품 카드 ─────────
export const PRODUCT_FIELDS = 'id,name,price,sale_price,status,thumbnail_url,is_new,is_best,sales_count,created_at,category_id,shipping_fee';

export function productCard(p, { rank } = {}) {
  const rate = discountRate(p);
  const sold = p.status === 'soldout';
  return `<article class="card">
    <div class="card-img">${p.thumbnail_url ? `<img src="${esc(p.thumbnail_url)}" alt="" loading="lazy">` : '상품 사진 준비 중'}</div>
    <button type="button" class="wish" aria-label="${esc(p.name)} 찜하기" aria-pressed="false" data-wish="${p.id}">${icons.heart}</button>
    <div class="card-body">
      ${sold ? '<span class="badge badge-sold">품절</span>' : ''}${rank ? `<span class="badge badge-best">BEST ${rank}</span>` : ''}${p.is_new && !rank ? '<span class="badge badge-new">NEW</span>' : ''}
      <h3><a href="product.html?id=${p.id}">${esc(p.name)}</a></h3>
      <p class="price">${rate ? `<span class="rate">${rate}%</span>` : ''}${won(salePrice(p))}${rate ? `<del>${won(p.price)}</del>` : ''}</p>
    </div>
  </article>`;
}

export function emptyState(msg) {
  return `<div class="empty" style="grid-column:1/-1"><img src="assets/img/hero-dog.svg" alt="">${esc(msg)}</div>`;
}

// 찜 버튼: 로그인 회원은 DB, 아니면 로그인 안내
export async function bindWishButtons(root = document) {
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    const { data } = await sb.from('wishlists').select('product_id');
    const set = new Set((data || []).map((w) => w.product_id));
    root.querySelectorAll('[data-wish]').forEach((b) => b.setAttribute('aria-pressed', set.has(b.dataset.wish) ? 'true' : 'false'));
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-wish]');
    if (!b) return;
    e.preventDefault();
    if (!session) { toast('로그인하면 찜할 수 있어요'); return; }
    const on = b.getAttribute('aria-pressed') === 'true';
    const id = b.dataset.wish;
    const { error } = on
      ? await sb.from('wishlists').delete().eq('product_id', id).eq('user_id', session.user.id)
      : await sb.from('wishlists').insert({ product_id: id, user_id: session.user.id });
    if (error) { toast('잠시 후 다시 시도해 주세요'); return; }
    b.setAttribute('aria-pressed', on ? 'false' : 'true');
    toast(on ? '찜을 해제했어요' : '찜했어요');
  });
}

// ───────── 회원 ─────────
export const pageUrl = (path) => new URL(path, location.href).href;

export async function requireLogin() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    location.replace(`login.html?next=${encodeURIComponent(location.pathname.split('/').pop() + location.search)}`);
    throw new Error('login required');
  }
  return session;
}

// 로그인 후 돌아갈 곳: 같은 사이트 안의 페이지 이름만 허용
export function safeNext(fallback = 'index.html') {
  const n = qs('next') || '';
  return /^[a-z0-9-]+\.html(\?[\w=&%.-]*)?$/i.test(n) ? n : fallback;
}

export function authErrorText(err) {
  const m = (err?.message || '').toLowerCase();
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return '지금은 오픈 준비 중이라 회원가입을 받지 않아요. 오픈하면 알려 드릴게요!';
  if (m.includes('invalid login')) return '이메일 또는 비밀번호가 맞지 않아요.';
  if (m.includes('email not confirmed')) return '메일함에서 가입 확인 메일의 링크를 먼저 눌러 주세요.';
  if (m.includes('already registered') || m.includes('already been registered')) return '이미 가입된 이메일이에요. 로그인해 주세요.';
  if (m.includes('password should be') || m.includes('weak')) return '비밀번호는 8자 이상, 영문과 숫자를 섞어 주세요.';
  if (m.includes('rate limit') || m.includes('security purposes')) return '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
  if (m.includes('same password') || m.includes('different from the old')) return '이전과 다른 비밀번호를 입력해 주세요.';
  return '처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export function validPassword(pw) { return pw.length >= 8 && /[a-z]/i.test(pw) && /\d/.test(pw); }
export function formatPhone(v) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  return d.length < 4 ? d : d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
}
