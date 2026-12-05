// Private built-panel consumer: synthetic literal content, never a deployed route.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { ConfigPanel, getServiceById } from '../dist/index.js'

const service = getServiceById('openweather')!
service.name = 'WeatherProviderWithAnUnbrokenLiteralServiceNameForNarrowSettings'
service.description = 'Complete literal description <weather>&status without markup interpretation.'
service.docsUrl = '/__config-boundary#documentation'
service.fields[0].label = 'WeatherCredentialWithAnUnbrokenLiteralFieldName'
service.fields[0].description = 'Keep the complete synthetic credential description readable.'
service.fields[0].envVar = 'SYNTHETIC_WEATHER_PROVIDER_CREDENTIAL_WITH_A_LONG_LITERAL_ENVIRONMENT_NAME'

createRoot(document.getElementById('root')!).render(
  <ConfigPanel services={['openweather']}
    title="ConfigurationWithAnUnbrokenLiteralPanelTitleForNarrowSettings" />
)
