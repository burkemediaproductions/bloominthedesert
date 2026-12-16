
const body = document.body;
const menuToggle = document.querySelector('.menu-toggle');
const mobileMenu = document.getElementById('mobile-menu');
const menuClose = document.querySelector('.menu-close');
let lastFocused = null;

function openMenu() {
  if (!mobileMenu || !menuToggle) return;
  lastFocused = document.activeElement;
  mobileMenu.hidden = false;
  mobileMenu.setAttribute('aria-hidden', 'false');
  menuToggle.setAttribute('aria-expanded', 'true');
  body.style.overflow = 'hidden';
  mobileMenu.querySelector('a,button')?.focus();
}
function closeMenu() {
  if (!mobileMenu || !menuToggle) return;
  mobileMenu.hidden = true;
  mobileMenu.setAttribute('aria-hidden', 'true');
  menuToggle.setAttribute('aria-expanded', 'false');
  body.style.overflow = '';
  lastFocused?.focus();
}
menuToggle?.addEventListener('click', () => {
  const expanded = menuToggle.getAttribute('aria-expanded') === 'true';
  expanded ? closeMenu() : openMenu();
});
menuClose?.addEventListener('click', closeMenu);
mobileMenu?.addEventListener('click', (e) => {
  if (e.target === mobileMenu) closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeMenu();
    document.querySelectorAll('.nav-dropdown-toggle[aria-expanded="true"]').forEach((btn) => {
      btn.setAttribute('aria-expanded', 'false');
      const panel = document.getElementById(btn.getAttribute('aria-controls'));
      if (panel) panel.hidden = true;
    });
  }
});

const desktopDropdowns = document.querySelectorAll('.has-dropdown');
desktopDropdowns.forEach((item) => {
  const btn = item.querySelector('.nav-dropdown-toggle');
  const panel = btn ? document.getElementById(btn.getAttribute('aria-controls')) : null;
  if (!btn || !panel) return;
  panel.hidden = false;
  const openDropdown = () => { panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); };
  const closeDropdown = () => btn.setAttribute('aria-expanded', 'false');
  item.addEventListener('mouseenter', openDropdown);
  item.addEventListener('mouseleave', closeDropdown);
  btn.addEventListener('focus', openDropdown);
  item.addEventListener('focusout', (e) => {
    if (!item.contains(e.relatedTarget)) closeDropdown();
  });
  btn.addEventListener('click', () => {
    const expanded = btn.getAttribute('aria-expanded') === 'true';
    document.querySelectorAll('.nav-dropdown-toggle').forEach((other) => other.setAttribute('aria-expanded', 'false'));
    panel.hidden = false;
    btn.setAttribute('aria-expanded', String(!expanded));
  });
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.has-dropdown')) {
    document.querySelectorAll('.nav-dropdown-toggle').forEach((btn) => btn.setAttribute('aria-expanded', 'false'));
  }
});

const slides = document.querySelectorAll('.hero-slide');
let slideIndex = 0;
if (slides.length > 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  slides[0].classList.add('active');
  setInterval(() => {
    slides[slideIndex].classList.remove('active');
    slideIndex = (slideIndex + 1) % slides.length;
    slides[slideIndex].classList.add('active');
  }, 5000);
}

const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) entry.target.classList.add('visible');
  });
}, { threshold: 0.16 });
document.querySelectorAll('.reveal').forEach(el => observer.observe(el));

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!prefersReducedMotion) {
  const parallaxItems = document.querySelectorAll('[data-parallax]');
  const updateParallax = () => {
    const scrollY = window.scrollY;
    parallaxItems.forEach((item) => {
      const speed = parseFloat(item.dataset.parallax || '0.08');
      const rect = item.getBoundingClientRect();
      const offset = (rect.top + scrollY - scrollY - window.innerHeight / 2) * speed;
      item.style.setProperty('--parallax-offset', `${Math.max(-30, Math.min(30, offset))}px`);
    });
  };
  updateParallax();
  window.addEventListener('scroll', updateParallax, { passive: true });
}

document.querySelectorAll('a[href="#top"]').forEach(link => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  });
});

// Inline community slider
const communitySlider = document.getElementById('community-slider');

if (communitySlider) {
  const slides = communitySlider.querySelectorAll('.inline-slide');
  const dots = communitySlider.querySelectorAll('.inline-slider-dots button');
  const nextBtn = communitySlider.querySelector('.inline-slider-next');
  const prevBtn = communitySlider.querySelector('.inline-slider-prev');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let current = 0;
  let timer = null;
  let sliderVisible = true;

  function goToSlide(index) {
    current = index;

    slides.forEach((slide, i) => {
      slide.classList.toggle('active', i === current);
    });

    dots.forEach((dot, i) => {
      dot.classList.toggle('active', i === current);
    });

    updateSliderHeight();
  }

  function nextSlide() {
    goToSlide((current + 1) % slides.length);
  }

  function prevSlide() {
    goToSlide((current - 1 + slides.length) % slides.length);
  }

  function stopAutoplay() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function startAutoplay() {
    if (reducedMotion || !sliderVisible || slides.length <= 1) return;
    stopAutoplay();
    timer = setInterval(nextSlide, 5000);
  }

  function restartAutoplay() {
    stopAutoplay();
    startAutoplay();
  }

  function updateSliderHeight() {
    const activeImage = slides[current]?.querySelector('img');
    if (!activeImage) return;

    const applyHeight = () => {
      const naturalWidth = activeImage.naturalWidth;
      const naturalHeight = activeImage.naturalHeight;
      const sliderWidth = communitySlider.clientWidth;

      if (!naturalWidth || !naturalHeight || !sliderWidth) return;

      const ratio = naturalHeight / naturalWidth;
      const computedHeight = Math.round(sliderWidth * ratio);

      const minHeight = window.innerWidth <= 760 ? 360 : 460;
      const maxHeight = window.innerWidth <= 760 ? 620 : 760;

      const finalHeight = Math.max(minHeight, Math.min(maxHeight, computedHeight));
      communitySlider.style.height = `${finalHeight}px`;
    };

    if (activeImage.complete) {
      applyHeight();
    } else {
      activeImage.addEventListener('load', applyHeight, { once: true });
    }
  }

  nextBtn?.addEventListener('click', () => {
    nextSlide();
    restartAutoplay();
  });

  prevBtn?.addEventListener('click', () => {
    prevSlide();
    restartAutoplay();
  });

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => {
      goToSlide(index);
      restartAutoplay();
    });
  });

  let touchStartX = 0;

  communitySlider.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
  }, { passive: true });

  communitySlider.addEventListener('touchend', (e) => {
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX - touchEndX;

    if (Math.abs(diff) > 50) {
      if (diff > 0) nextSlide();
      else prevSlide();
      restartAutoplay();
    }
  }, { passive: true });

  communitySlider.addEventListener('mouseenter', stopAutoplay);
  communitySlider.addEventListener('mouseleave', startAutoplay);
  communitySlider.addEventListener('focusin', stopAutoplay);
  communitySlider.addEventListener('focusout', startAutoplay);

  const sliderObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      sliderVisible = entry.isIntersecting;
      if (sliderVisible) startAutoplay();
      else stopAutoplay();
    });
  }, { threshold: 0.2 });

  sliderObserver.observe(communitySlider);

  window.addEventListener('resize', updateSliderHeight);

  slides.forEach((slide) => {
    const img = slide.querySelector('img');
    if (img && !img.complete) {
      img.addEventListener('load', updateSliderHeight);
    }
  });

  goToSlide(0);
  updateSliderHeight();
  startAutoplay();
}
let lastScrollY = window.scrollY;

function handleTopbarCollapse() {
  const header = document.querySelector('.site-header');
  if (!header) return;

  const isMobile = window.innerWidth <= 760;
  if (!isMobile) {
    header.classList.remove('topbar-collapsed');
    lastScrollY = window.scrollY;
    return;
  }

  const currentScrollY = window.scrollY;

  if (currentScrollY > 80 && currentScrollY > lastScrollY) {
    header.classList.add('topbar-collapsed');
  } else {
    header.classList.remove('topbar-collapsed');
  }

  lastScrollY = currentScrollY;
}

window.addEventListener('scroll', handleTopbarCollapse, { passive: true });
window.addEventListener('resize', handleTopbarCollapse);
handleTopbarCollapse();