const { useState, useEffect, useRef } = React;

function App() {
  const [pacientes, setPacientes] = useState([]);
  const [consultas, setConsultas] = useState([]);
  const [gravacoes, setGravacoes] = useState({});
  const [loading, setLoading] = useState(false);
  
  // Estados para formulários
  const [novoPaciente, setNovoPaciente] = useState({ nome: '', telefone: '', email: '' });
  const [novaConsulta, setNovaConsulta] = useState({
    paciente_id: '',
    data_consulta: '',
    hora_consulta: '',
    observacoes: ''
  });
  
  // Estados para gravação
  const [recording, setRecording] = useState(false);
  const [recordingForConsulta, setRecordingForConsulta] = useState(null);
  const [recordingTime, setRecordingTime] = useState(0);
  
  // Estado para PWA - Detectar online/offline
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showInstallButton, setShowInstallButton] = useState(false);
  
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  // Carregar dados iniciais
  useEffect(() => {
    carregarPacientes();
    carregarConsultas();
  }, []);

  // Timer para gravação
  useEffect(() => {
    if (recording) {
      timerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } else {
      clearInterval(timerRef.current);
      setRecordingTime(0);
    }
    
    return () => clearInterval(timerRef.current);
  }, [recording]);

  // Detectar status online/offline
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Detectar evento de instalação PWA
  useEffect(() => {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallButton(true);
    });
  }, []);

  const carregarPacientes = async () => {
    try {
      const response = await fetch('http://localhost:3000/pacientes');
      const data = await response.json();
      setPacientes(data);
    } catch (error) {
      console.error('Erro ao carregar pacientes:', error);
      if (!isOnline) {
        alert('Você está offline. Os dados podem estar desatualizados.');
      }
    }
  };

  const carregarConsultas = async () => {
    try {
      const response = await fetch('http://localhost:3000/consultas');
      const data = await response.json();
      setConsultas(data);
      
      data.forEach(consulta => {
        carregarGravacoes(consulta.id);
      });
    } catch (error) {
      console.error('Erro ao carregar consultas:', error);
      if (!isOnline) {
        alert('Você está offline. Os dados podem estar desatualizados.');
      }
    }
  };

  const carregarGravacoes = async (consultaId) => {
    try {
      const response = await fetch(`http://localhost:3000/gravacoes/${consultaId}`);
      const data = await response.json();
      setGravacoes(prev => ({ ...prev, [consultaId]: data }));
    } catch (error) {
      console.error('Erro ao carregar gravações:', error);
    }
  };

  // Função para instalar o PWA
  const installPWA = () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then((choiceResult) => {
        if (choiceResult.outcome === 'accepted') {
          console.log('Usuário aceitou instalar o app');
          setShowInstallButton(false);
        }
        setDeferredPrompt(null);
      });
    }
  };

  // CRUD Pacientes
  const salvarPaciente = async (e) => {
    e.preventDefault();
    if (!novoPaciente.nome) return;
    
    try {
      await fetch('http://localhost:3000/pacientes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(novoPaciente)
      });
      
      setNovoPaciente({ nome: '', telefone: '', email: '' });
      carregarPacientes();
      
      if (Notification.permission === 'granted') {
        new Notification('Paciente cadastrado', {
          body: `${novoPaciente.nome} foi adicionado com sucesso!`,
          icon: 'icon-192.png'
        });
      }
    } catch (error) {
      console.error('Erro ao salvar paciente:', error);
      alert('Erro ao salvar paciente. Verifique sua conexão.');
    }
  };

  // CRUD Consultas
  const salvarConsulta = async (e) => {
    e.preventDefault();
    if (!novaConsulta.paciente_id || !novaConsulta.data_consulta || !novaConsulta.hora_consulta) return;
    
    try {
      await fetch('http://localhost:3000/consultas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(novaConsulta)
      });
      
      setNovaConsulta({
        paciente_id: '',
        data_consulta: '',
        hora_consulta: '',
        observacoes: ''
      });
      
      carregarConsultas();
      
      const dataHora = new Date(`${novaConsulta.data_consulta}T${novaConsulta.hora_consulta}`);
      const agora = new Date();
      const diffMs = dataHora - agora;
      
      if (diffMs > 0) {
        setTimeout(() => {
          if (Notification.permission === 'granted') {
            new Notification('Lembrete de Consulta', {
              body: `Consulta com ${pacientes.find(p => p.id == novaConsulta.paciente_id)?.nome} em 1 hora!`,
              tag: 'consulta-lembrete',
              icon: 'icon-192.png'
            });
          }
        }, diffMs - 3600000);
      }
    } catch (error) {
      console.error('Erro ao salvar consulta:', error);
      alert('Erro ao agendar consulta. Verifique sua conexão.');
    }
  };

  const atualizarStatus = async (id, status) => {
    try {
      const consulta = consultas.find(c => c.id === id);
      await fetch(`http://localhost:3000/consultas/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...consulta, status })
      });
      carregarConsultas();
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      alert('Erro ao atualizar consulta. Verifique sua conexão.');
    }
  };

  const excluirConsulta = async (id) => {
    if (confirm('Tem certeza que deseja excluir esta consulta?')) {
      try {
        await fetch(`http://localhost:3000/consultas/${id}`, {
          method: 'DELETE'
        });
        carregarConsultas();
      } catch (error) {
        console.error('Erro ao excluir consulta:', error);
        alert('Erro ao excluir consulta. Verifique sua conexão.');
      }
    }
  };

  // Gravação de áudio
  const iniciarGravacao = async (consultaId) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      
      const chunks = [];
      
      mediaRecorder.ondataavailable = event => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };
      
      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunks, { type: 'audio/webm' });
        
        const formData = new FormData();
        formData.append('audio', audioBlob, `consulta_${consultaId}_${Date.now()}.webm`);
        formData.append('consulta_id', consultaId);
        formData.append('duracao', recordingTime);
        
        try {
          await fetch('http://localhost:3000/gravacoes', {
            method: 'POST',
            body: formData
          });
          
          carregarGravacoes(consultaId);
          
          if (Notification.permission === 'granted') {
            new Notification('Áudio salvo', {
              body: `Gravação de ${recordingTime} segundos salva com sucesso!`,
              icon: 'icon-192.png'
            });
          }
        } catch (error) {
          console.error('Erro ao salvar áudio:', error);
          alert('Erro ao salvar a gravação. Verifique sua conexão.');
        }
        
        stream.getTracks().forEach(track => track.stop());
        setRecording(false);
        setRecordingForConsulta(null);
      };
      
      mediaRecorder.start(1000);
      setRecording(true);
      setRecordingForConsulta(consultaId);
      
    } catch (error) {
      console.error('Erro ao gravar:', error);
      alert('Não foi possível acessar o microfone. Verifique as permissões.');
    }
  };

  const pararGravacao = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
    }
  };

  const cancelarGravacao = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      setRecording(false);
      setRecordingForConsulta(null);
      setRecordingTime(0);
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Pedir permissão para notificações
  useEffect(() => {
    if (Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  return React.createElement('div', { className: 'container' },
    // Header com logo
    React.createElement('div', { className: 'header-with-logo' },
      React.createElement('img', { 
        src: 'log.png', 
        alt: 'Logo NEW YORK ESTD 2024', 
        className: 'logo' 
      }),
      React.createElement('h1', null, 'PsicoApp - Gestão de Consultas')
    ),

    // Botão de instalação PWA
    showInstallButton && React.createElement('div', { className: 'install-banner' },
      React.createElement('p', null, 'Instale o PsicoApp para acesso rápido!'),
      React.createElement('button', { 
        onClick: installPWA,
        className: 'install-button'
      }, '📲 Instalar App')
    ),

    // Indicador de status offline
    !isOnline && React.createElement('div', { className: 'offline-banner' },
      '📡 Você está offline. Os dados podem estar desatualizados.'
    ),

    // Formulário de Paciente
    React.createElement('section', null,
      React.createElement('h2', null, 'Novo Paciente'),
      React.createElement('form', { onSubmit: salvarPaciente, className: 'form-grid' },
        React.createElement('input', {
          type: 'text',
          placeholder: 'Nome completo *',
          value: novoPaciente.nome,
          onChange: e => setNovoPaciente({ ...novoPaciente, nome: e.target.value }),
          required: true
        }),
        React.createElement('input', {
          type: 'tel',
          placeholder: 'Telefone',
          value: novoPaciente.telefone,
          onChange: e => setNovoPaciente({ ...novoPaciente, telefone: e.target.value })
        }),
        React.createElement('input', {
          type: 'email',
          placeholder: 'Email',
          value: novoPaciente.email,
          onChange: e => setNovoPaciente({ ...novoPaciente, email: e.target.value })
        }),
        React.createElement('button', { type: 'submit' }, 'Salvar Paciente')
      )
    ),

    // Formulário de Consulta
    React.createElement('section', null,
      React.createElement('h2', null, 'Nova Consulta'),
      React.createElement('form', { onSubmit: salvarConsulta, className: 'form-grid' },
        React.createElement('select', {
          value: novaConsulta.paciente_id,
          onChange: e => setNovaConsulta({ ...novaConsulta, paciente_id: e.target.value }),
          required: true
        },
          React.createElement('option', { value: '' }, 'Selecione um paciente *'),
          pacientes.map(p => 
            React.createElement('option', { key: p.id, value: p.id }, p.nome)
          )
        ),
        React.createElement('input', {
          type: 'date',
          value: novaConsulta.data_consulta,
          onChange: e => setNovaConsulta({ ...novaConsulta, data_consulta: e.target.value }),
          required: true
        }),
        React.createElement('input', {
          type: 'time',
          value: novaConsulta.hora_consulta,
          onChange: e => setNovaConsulta({ ...novaConsulta, hora_consulta: e.target.value }),
          required: true
        }),
        React.createElement('textarea', {
          placeholder: 'Observações',
          value: novaConsulta.observacoes,
          onChange: e => setNovaConsulta({ ...novaConsulta, observacoes: e.target.value }),
          rows: '2'
        }),
        React.createElement('button', { type: 'submit' }, 'Agendar Consulta')
      )
    ),

    // Lista de Consultas
    React.createElement('section', { className: 'consultas-list' },
      React.createElement('h2', null, 'Consultas Agendadas'),
      consultas.length === 0 
        ? React.createElement('p', null, 'Nenhuma consulta agendada')
        : consultas.map(consulta => 
            React.createElement('div', { key: consulta.id, className: 'consulta-card' },
              React.createElement('div', { className: 'consulta-info' },
                React.createElement('h3', null, consulta.paciente_nome || 'Paciente não encontrado'),
                React.createElement('p', null, 
                  `Data: ${new Date(consulta.data_consulta).toLocaleDateString('pt-BR')} `,
                  `Hora: ${consulta.hora_consulta}`
                ),
                React.createElement('p', null, `Observações: ${consulta.observacoes || 'Sem observações'}`),
                React.createElement('span', { className: `status-badge status-${consulta.status}` }, consulta.status),
                
                // Gravações desta consulta
                React.createElement('div', { className: 'gravacoes-list' },
                  gravacoes[consulta.id]?.map(g => 
                    React.createElement('div', { key: g.id, className: 'gravacao-item' },
                      React.createElement('audio', { 
                        controls: true,
                        src: `http://localhost:3000/uploads/${g.arquivo_audio}`,
                        className: 'audio-player'
                      }),
                      React.createElement('small', null, 
                        `Data: ${new Date(g.created_at).toLocaleString('pt-BR')} - `
                      ),
                      React.createElement('small', null, `Duração: ${g.duracao || 0}s`)
                    )
                  )
                )
              ),
              
              React.createElement('div', { className: 'consulta-actions' },
                recording && recordingForConsulta === consulta.id ? (
                  React.createElement('div', { className: 'recording-controls' },
                    React.createElement('span', { className: 'recording-indicator' },
                      'Gravando... ',
                      formatTime(recordingTime)
                    ),
                    React.createElement('button', {
                      onClick: pararGravacao,
                      className: 'secondary'
                    }, 'Parar e Salvar'),
                    React.createElement('button', {
                      onClick: cancelarGravacao,
                      className: 'danger'
                    }, 'Cancelar')
                  )
                ) : (
                  React.createElement('button', {
                    onClick: () => iniciarGravacao(consulta.id),
                    disabled: recording,
                    className: recording ? '' : 'secondary'
                  }, recording ? 'Gravando...' : 'Gravar Sessão')
                ),
                
                React.createElement('button', {
                  onClick: () => atualizarStatus(consulta.id, 'concluida'),
                  className: 'secondary'
                }, 'Concluir'),
                
                React.createElement('button', {
                  onClick: () => atualizarStatus(consulta.id, 'cancelada'),
                  className: 'danger'
                }, 'Cancelar'),
                
                React.createElement('button', {
                  onClick: () => excluirConsulta(consulta.id),
                  className: 'danger'
                }, 'Excluir')
              )
            )
          )
    )
  );
}

ReactDOM.render(React.createElement(App), document.getElementById('root'));