import { Component, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

const SHARED_DB_URL = 'http://172.22.48.1:4300/entries';

function getCookie(name: string): string | null {
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : null;
}

// TODO: replace with real token decoding logic.
function decodeToken(token: string | null): { username: string, isAdmin: boolean } | null {
  if (token === null) return null;
  
  const decodedString = atob(token); 
  const parsedToken = JSON.parse(decodedString);

  return parsedToken;
}

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnDestroy {
  protected readonly username = signal<string | null>(null);
  protected readonly isAdmin = signal<boolean | null>(null);
  protected readonly messages = signal<string[]>([]);
  protected newMessage = '';

  private readonly pollHandle: ReturnType<typeof setInterval>;

  constructor() {
    let token = getCookie('token');
    if (token) {
      const decoded = decodeToken(token);
      this.username.set(decoded?.username ?? null);
      this.isAdmin.set(decoded?.isAdmin ?? null);
    }
    this.loadMessages();
    this.pollHandle = setInterval(() => this.loadMessages(), 1000);
  }

  ngOnDestroy(): void {
    clearInterval(this.pollHandle);
  }

  protected async submitMessage(): Promise<void> {
    const message = this.newMessage.trim();
    if (!message) return;

    await fetch(SHARED_DB_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });

    this.newMessage = '';
    await this.loadMessages();
  }

  private async loadMessages(): Promise<void> {
    const response = await fetch(SHARED_DB_URL);
    const entries: { message?: string }[] = await response.json();
    this.messages.set(entries.map((entry) => entry.message ?? '').filter(Boolean));
  }
}

/*

  eyAidXNlcm5hbWUiOiAiTWFrYWkiLCAiaXNBZG1pbiI6IHRydWUgfQ==        { "username": "Makai", "isAdmin": true }

  eyAidXNlcm5hbWUiOiAiRGVmZSIsICJpc0FkbWluIjogZmFsc2UgfQ==        { "username": "Defe", "isAdmin": false }

*/