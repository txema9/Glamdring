export function setupLearning({ $, el, request, action, row, rows, source }) {
  async function loadTraining() {
    const { catalog, news, saved, summaries, telegramConfigured, emailConfigured } = await request('/api/training');
    $('telegram-status').textContent = telegramConfigured ? 'Configurado' : 'Sin configurar';
    $('email-status').textContent = emailConfigured ? 'Configurado' : 'Sin configurar';
    for (const [id, items] of [['catalog', catalog], ['news', news]]) {
      rows(id, items.map(item => {
        const { article, content } = row(item.title, [item.source, item.day].filter(Boolean).join(' · '));
        content.append(source(item.url, 'Abrir fuente'));
        const button = el('button', 'Guardar');
        button.addEventListener('click', () => action(button, async () => {
          await request('/api/training/bookmarks', 'POST',
            { title: item.title.slice(0, 140), source: item.source, url: item.url });
          await loadTraining();
        }, 'Enlace guardado.'));
        article.append(button);
        return article;
      }), 'El primer resumen aparecerá cuando se ejecute el flujo de AWS.');
    }
    rows('training-summaries', summaries.map(item => row(`Semana del ${item.week}`,
      `${item.count} novedades detectadas · ${item.created}`).article), 'Sin ejecuciones semanales.');
    rows('bookmarks', saved.map(item => {
      const { article, content } = row(item.title, item.source);
      content.append(source(item.url, 'Abrir'));
      const state = document.createElement('select');
      state.setAttribute('aria-label', `Progreso de ${item.title}`);
      state.append(new Option('Guardado', 'saved'), new Option('En curso', 'started'), new Option('Hecho', 'done'));
      state.value = item.status;
      state.addEventListener('change', () => action(state, async () => {
        try { await request(`/api/training/bookmarks/${item.id}`, 'PATCH', { status: state.value }); }
        catch (error) { state.value = item.status; throw error; }
        item.status = state.value;
      }, 'Progreso guardado.'));
      article.append(state);
      return article;
    }), 'Guarda un enlace de LinkedIn, un curso o un recurso para seguir su progreso.');
  }

  $('bookmark-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    action(event.submitter, async () => {
      await request('/api/training/bookmarks', 'POST', Object.fromEntries(new FormData(form)));
      form.reset();
      await loadTraining();
    }, 'Enlace guardado.');
  });

  async function loadAcademy() {
    const { lessons } = await request('/api/academy');
    $('lessons').replaceChildren(...lessons.map(lesson => {
      const panel = document.createElement('details');
      panel.className = 'lesson';
      const progress = el('span', lesson.progress ? ` · ${lesson.progress.score}/${lesson.progress.total}` : '');
      const summary = el('summary', lesson.title);
      summary.append(progress);
      panel.append(summary, el('p', lesson.text), el('h3', 'Ejercicio práctico'), el('p', lesson.practice),
        source(lesson.source, 'Leer documentación o caso publicado'));
      const download = el('a', 'Descargar práctica para n8n');
      download.href = `/api/academy/${lesson.id}/workflow`;
      download.download = '';
      const practical = el('p', '');
      practical.append(download);
      panel.append(practical);
      const quiz = document.createElement('form');
      for (const [index, question] of lesson.questions.entries()) {
        const field = document.createElement('fieldset');
        field.append(el('legend', question.prompt));
        for (const [option, caption] of question.options.entries()) {
          const label = el('label', '');
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = `answer-${index}`;
          input.value = option;
          input.required = true;
          label.append(input, caption);
          field.append(label);
        }
        quiz.append(field);
      }
      const result = el('div', '');
      result.setAttribute('aria-live', 'polite');
      quiz.append(el('button', 'Corregir test'));
      quiz.addEventListener('submit', event => {
        event.preventDefault();
        const data = new FormData(quiz);
        const answers = lesson.questions.map((_, index) => Number(data.get(`answer-${index}`)));
        action(event.submitter, async () => {
          const value = await request(`/api/academy/${lesson.id}/quiz`, 'POST', { answers });
          progress.textContent = ` · ${value.score}/${value.total}`;
          result.replaceChildren(el('strong', `Resultado ${value.score}/${value.total}`),
            ...value.feedback.map((item, index) => el('p', `${index + 1}. ${item.correct ? 'Correcta' : 'Incorrecta'}. ${item.why}`)));
        }, 'Test corregido.');
      });
      panel.append(quiz, result);
      return panel;
    }));
  }
  return { loadTraining, loadAcademy };
}
