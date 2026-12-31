import { ChangeDetectionStrategy, Component, inject, OnInit, ChangeDetectorRef } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { CldImagePipe } from '../../pipes/cld-image.pipe';
import { LocalizePipe } from '../../pipes/localize.pipe';
import { SiteSettingsService } from '../../../core/services/settings.service';
import { CategoryService } from '../../../core/services/category.service';
import { ICategory } from '../../../core/models/category.model';
import { store } from '../../../../environments/store';

@Component({
  selector: 'app-footer',
  imports: [RouterLink, TranslatePipe, CldImagePipe, LocalizePipe],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FooterComponent implements OnInit {
  private settingsService = inject(SiteSettingsService);
  private categoryService = inject(CategoryService);
  private cdr = inject(ChangeDetectorRef);

  currentYear = new Date().getFullYear();
  logoUrl = 'assets/logobluewithoutbg.png';
  social = { facebook: '', instagram: '', whatsapp: '', phone: '' };
  categories: ICategory[] = [];
  readonly storeName = store.titleBrand;
  /** Single-category store: no category links. */
  readonly isScoped = !!store.productScope;

  ngOnInit(): void {
    this.settingsService.getSettings().subscribe(settings => {
      if (settings.logo) {
        this.logoUrl = this.settingsService.getLogoUrl(settings.logo);
      }
      if (settings.social) {
        this.social = settings.social;
      }
      this.cdr.markForCheck();
    });

    if (this.isScoped) return;

    this.categoryService.getAll().subscribe(cats => {
      this.categories = cats;
      this.cdr.markForCheck();
    });
  }
}
