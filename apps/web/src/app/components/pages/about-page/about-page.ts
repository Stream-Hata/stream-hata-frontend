import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiIcon, TuiLink } from '@taiga-ui/core';
import { Logo } from '../../ui/logo/logo';

@Component({
	imports: [RouterLink, TuiIcon, TuiLink, Logo, TranslatePipe],
	selector: 'app-about-page',
	styleUrl: './about-page.scss',
	templateUrl: './about-page.html',
})
export default class AboutPage {}
