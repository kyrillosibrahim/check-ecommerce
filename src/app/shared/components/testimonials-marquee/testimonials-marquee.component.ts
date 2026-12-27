import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslationService } from '../../../core/services/translation.service';

interface Feature {
  icon: string;
  titleAr: string;
  subAr: string;
  textAr: string;
  title: string;
  sub: string;
  text: string;
}

// Store facts only (FAQ, checkout and return policy) — no invented customer reviews.
const FEATURES: Feature[] = [
  {
    icon: 'bi-patch-check',
    titleAr: 'منتجات أصلية', subAr: 'من مصادر موثوقة',
    textAr: 'بنجيب المنتجات من مصادرها الموثوقة، ولو عندك سؤال عن أي منتج اسألنا قبل ما تطلب.',
    title: 'Original products', sub: 'From trusted sources',
    text: 'We source products from trusted suppliers. Have a question about a product? Ask us before you order.',
  },
  {
    icon: 'bi-cash-coin',
    titleAr: 'الدفع عند الاستلام', subAr: 'ادفع لما طلبك يوصل',
    textAr: 'مش لازم تدفع حاجة مقدّم، تقدر تدفع كاش للمندوب لما الطلب يوصلك، والخدمة دي عليها رسوم بسيطة.',
    title: 'Cash on delivery', sub: 'Pay when your order arrives',
    text: 'No need to pay upfront. Pay the courier in cash when your order arrives, for a small fee.',
  },
  {
    icon: 'bi-phone',
    titleAr: 'إنستاباي أو أي محفظة', subAr: 'وخصم ٥٠٪ على الشحن',
    textAr: 'لو حوّلت بإنستاباي أو فودافون كاش أو أي محفظة، بتاخد خصم ٥٠٪ على مصاريف الشحن.',
    title: 'InstaPay or any wallet', sub: '50% off shipping',
    text: 'Pay with InstaPay, Vodafone Cash or any wallet and get 50% off the shipping fee.',
  },
  {
    icon: 'bi-truck',
    titleAr: 'توصيل لكل المحافظات', subAr: 'القاهرة والجيزة في يوم أو يومين',
    textAr: 'الطلب بيوصل القاهرة والجيزة في يوم أو يومين شغل، وباقي المحافظات في يومين لتلات أيام.',
    title: 'Delivery to all governorates', sub: 'Cairo & Giza in 1–2 days',
    text: 'Orders reach Cairo and Giza in 1–2 working days, and other governorates in 2–3 working days.',
  },
  {
    icon: 'bi-arrow-repeat',
    titleAr: 'استرجاع أو استبدال', subAr: 'خلال ٧ أيام من الاستلام',
    textAr: 'لو المنتج وصلك تالف أو فيه عيب أو غلط أو منتهي الصلاحية، كلّمنا خلال ٧ أيام ونرجّعلك فلوسك أو نبدّله.',
    title: 'Refund or replacement', sub: 'Within 7 days of delivery',
    text: 'If an item arrives damaged, defective, wrong or expired, contact us within 7 days for a refund or replacement.',
  },
  {
    icon: 'bi-whatsapp',
    titleAr: 'كلّمنا على واتساب', subAr: 'لأي استفسار قبل أو بعد الطلب',
    textAr: 'محتار بين منتجين أو عايز تسأل عن طلبك؟ ابعتلنا على واتساب ونرد عليك.',
    title: 'Chat with us on WhatsApp', sub: 'Before or after you order',
    text: 'Not sure which product to pick, or want to check on your order? Message us on WhatsApp and we will reply.',
  },
];

@Component({
  selector: 'app-testimonials-marquee',
  imports: [],
  templateUrl: './testimonials-marquee.component.html',
  styleUrl: './testimonials-marquee.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestimonialsMarqueeComponent {
  translationService = inject(TranslationService);

  readonly features = FEATURES;

  getTitle(f: Feature): string {
    return this.translationService.isArabic() ? f.titleAr : f.title;
  }

  getSub(f: Feature): string {
    return this.translationService.isArabic() ? f.subAr : f.sub;
  }

  getText(f: Feature): string {
    return this.translationService.isArabic() ? f.textAr : f.text;
  }
}
