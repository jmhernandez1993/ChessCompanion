import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import pieces from './assets/pieces.svg?raw'
import { App } from './App'
import { UpdateBar } from './components/Version'
import { keepCurrent } from './update'
import './index.css'

const sprite = document.createElement('div')
sprite.hidden = true
sprite.innerHTML = pieces
document.body.prepend(sprite)
createRoot(document.getElementById('root')!).render(<StrictMode><UpdateBar /><App /></StrictMode>)
keepCurrent()
